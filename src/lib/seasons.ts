import {
  Timestamp,
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type DocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { db, subscribeWithRetry } from "./firebase";
import type { RatingScale } from "./rooms";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Season {
  id: string;
  name: string;
  startedAt?: Timestamp | null;
  /** Exclusive end limit (UTC). null = no automatic end. */
  endsAt: Timestamp | null;
  /** Set when the owner closes the season manually. */
  endedAt: Timestamp | null;
  /** Extra days after `endsAt` in which voting is still allowed. */
  voteGraceDays: number;
  ratingScale: RatingScale;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type SeasonPhase = "active" | "final-vote" | "ended";

export interface SeasonStatus {
  phase: SeasonPhase;
  acceptsItems: boolean;
  acceptsVotes: boolean;
  /** ms until `endsAt`; only while the phase is "active" and an end exists. */
  msUntilEnd: number | null;
  /** ms until voting closes; only while the phase is "final-vote". */
  msUntilVoteEnd: number | null;
}

// ---------------------------------------------------------------------------
// Time (stored in UTC, shown in Brasília time — UTC-3, no DST)
// ---------------------------------------------------------------------------

export const BRAZIL_TIME_ZONE = "America/Sao_Paulo";
const BRAZIL_UTC_OFFSET_HOURS = 3;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

export const VOTE_GRACE_OPTIONS = [0, 3, 7, 14] as const;
export const DEFAULT_VOTE_GRACE_DAYS = 7;

const brazilDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRAZIL_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function formatBrazilDate(ms: number): string {
  return brazilDateFormatter.format(new Date(ms));
}

export function currentBrazilYear(nowMs: number = Date.now()): number {
  return new Date(nowMs - BRAZIL_UTC_OFFSET_HOURS * HOUR_MS).getUTCFullYear();
}

/** 00:00 in Brasília of the given calendar day, as a UTC instant (ms). */
function brazilMidnightMs(year: number, monthIndex: number, day: number): number {
  return Date.UTC(year, monthIndex, day, BRAZIL_UTC_OFFSET_HOURS);
}

/** Exclusive end limit for a civil year: 00:00 (Brasília) of Jan 1 of the next year. */
export function calendarYearEndsAtMs(year: number): number {
  return brazilMidnightMs(year + 1, 0, 1);
}

/** Exclusive end limit for "ends on this day": 00:00 (Brasília) of the day after. */
function endOfDayEndsAtMs(isoDate: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const [, year, month, day] = match;
  return brazilMidnightMs(Number(year), Number(month) - 1, Number(day) + 1);
}

/** "2026-12-31"-style ISO date of the last day a given end limit still covers. */
function lastDayIso(endsAtMs: number): string {
  const d = new Date(endsAtMs - 1 - BRAZIL_UTC_OFFSET_HOURS * HOUR_MS);
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${d.getUTCFullYear()}-${month}-${day}`;
}

/** Last day covered by the season's end (the limit itself is exclusive). */
export function formatSeasonLastDay(endsAtMs: number): string {
  return formatBrazilDate(endsAtMs - 1);
}

export function formatTimeLeft(ms: number): string {
  if (ms >= DAY_MS) {
    const days = Math.ceil(ms / DAY_MS);
    return `${days} dia${days === 1 ? "" : "s"}`;
  }
  if (ms > HOUR_MS) {
    return `${Math.ceil(ms / HOUR_MS)} horas`;
  }
  return "menos de 1 hora";
}

// ---------------------------------------------------------------------------
// Status (derived from dates — nothing is written when a season "expires")
// ---------------------------------------------------------------------------

function graceEndMs(season: Season, endsAtMs: number): number {
  return endsAtMs + (season.voteGraceDays ?? 0) * DAY_MS;
}

/** A missing season means a legacy room without seasons: always writable. */
export function getSeasonStatus(season: Season | null | undefined, nowMs: number): SeasonStatus {
  if (!season) {
    return {
      phase: "active",
      acceptsItems: true,
      acceptsVotes: true,
      msUntilEnd: null,
      msUntilVoteEnd: null,
    };
  }

  if (season.endedAt) {
    return {
      phase: "ended",
      acceptsItems: false,
      acceptsVotes: false,
      msUntilEnd: null,
      msUntilVoteEnd: null,
    };
  }

  const endsAtMs = season.endsAt?.toMillis() ?? null;
  if (endsAtMs == null || nowMs < endsAtMs) {
    return {
      phase: "active",
      acceptsItems: true,
      acceptsVotes: true,
      msUntilEnd: endsAtMs == null ? null : endsAtMs - nowMs,
      msUntilVoteEnd: null,
    };
  }

  const voteEndMs = graceEndMs(season, endsAtMs);
  if (nowMs < voteEndMs) {
    return {
      phase: "final-vote",
      acceptsItems: false,
      acceptsVotes: true,
      msUntilEnd: null,
      msUntilVoteEnd: voteEndMs - nowMs,
    };
  }

  return {
    phase: "ended",
    acceptsItems: false,
    acceptsVotes: false,
    msUntilEnd: null,
    msUntilVoteEnd: null,
  };
}

/** Next instant at which the derived status will change by itself, if any. */
function nextTransitionMs(season: Season | null | undefined, nowMs: number): number | null {
  if (!season || season.endedAt) return null;
  const endsAtMs = season.endsAt?.toMillis() ?? null;
  if (endsAtMs == null) return null;
  if (nowMs < endsAtMs) return endsAtMs;
  const voteEndMs = graceEndMs(season, endsAtMs);
  return nowMs < voteEndMs ? voteEndMs : null;
}

/**
 * Status of a season that flips on its own when its end (or the end of the
 * voting grace) arrives while the page is open.
 */
export function useSeasonStatus(season: Season | null | undefined): SeasonStatus {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    // The page may have been open for a while when a new snapshot arrives.
    if (Date.now() - now > 1000) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- refreshes a stale clock after the season changes
      setNow(Date.now());
      return;
    }

    const next = nextTransitionMs(season, Date.now());
    if (next == null) return;
    const delay = Math.min(Math.max(next - Date.now(), 0) + 100, MAX_TIMEOUT_MS);
    const id = setTimeout(() => setNow(Date.now()), delay);
    return () => clearTimeout(id);
  }, [season, now]);

  return getSeasonStatus(season, now);
}

/** One-line summary for chips, e.g. "Temporada 2026 · termina em 12 dias". */
export function seasonSummary(season: Season | null | undefined, status: SeasonStatus): string {
  if (!season) return "";
  const base = `Temporada ${season.name}`;
  if (status.phase === "ended") return `${base} · encerrada`;
  if (status.phase === "final-vote" && status.msUntilVoteEnd != null) {
    return `${base} · votação final (${formatTimeLeft(status.msUntilVoteEnd)})`;
  }
  if (status.msUntilEnd != null) return `${base} · termina em ${formatTimeLeft(status.msUntilEnd)}`;
  return base;
}

// ---------------------------------------------------------------------------
// Form values -> season fields
// ---------------------------------------------------------------------------

export type SeasonEndMode = "calendar-year" | "custom" | "none";

export interface SeasonFormValues {
  mode: SeasonEndMode;
  /** Used by "custom" and "none". For "calendar-year" the name is the year. */
  name: string;
  year: string;
  /** ISO date (YYYY-MM-DD), last day of the season, for "custom". */
  endDate: string;
  voteGraceDays: number;
}

export interface ResolvedSeason {
  name: string;
  endsAt: Date | null;
  voteGraceDays: number;
}

export function defaultSeasonFormValues(year: number = currentBrazilYear()): SeasonFormValues {
  return {
    mode: "calendar-year",
    name: "",
    year: String(year),
    endDate: "",
    voteGraceDays: DEFAULT_VOTE_GRACE_DAYS,
  };
}

/** Rebuilds the form from an existing season (used when editing its end). */
export function seasonToFormValues(season: Season): SeasonFormValues {
  const endsAtMs = season.endsAt?.toMillis() ?? null;
  const base = {
    name: season.name,
    voteGraceDays: season.voteGraceDays ?? DEFAULT_VOTE_GRACE_DAYS,
  };

  if (endsAtMs == null) {
    return { ...base, mode: "none", year: String(currentBrazilYear()), endDate: "" };
  }

  const lastDay = lastDayIso(endsAtMs);
  const lastYear = Number(lastDay.slice(0, 4));
  if (calendarYearEndsAtMs(lastYear) === endsAtMs) {
    return { ...base, mode: "calendar-year", year: String(lastYear), endDate: "" };
  }

  return { ...base, mode: "custom", year: String(currentBrazilYear()), endDate: lastDay };
}

export type ResolveResult = ({ ok: true } & ResolvedSeason) | { ok: false; error: string };

export function resolveSeasonForm(values: SeasonFormValues, nowMs: number = Date.now()): ResolveResult {
  const { mode, voteGraceDays } = values;

  if (mode === "calendar-year") {
    const year = Number(values.year);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return { ok: false, error: "Informe um ano válido (ex: 2026)." };
    }
    const endsAtMs = calendarYearEndsAtMs(year);
    if (endsAtMs <= nowMs) {
      return { ok: false, error: `O ano ${year} já terminou.` };
    }
    return { ok: true, name: String(year), endsAt: new Date(endsAtMs), voteGraceDays };
  }

  const name = values.name.trim();
  if (!name) return { ok: false, error: "Dê um nome pra temporada." };

  if (mode === "none") {
    return { ok: true, name, endsAt: null, voteGraceDays };
  }

  const endsAtMs = endOfDayEndsAtMs(values.endDate);
  if (endsAtMs == null) return { ok: false, error: "Escolha a data de fim." };
  if (endsAtMs <= nowMs) return { ok: false, error: "A data de fim precisa estar no futuro." };
  return { ok: true, name, endsAt: new Date(endsAtMs), voteGraceDays };
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

export function newSeasonRef(roomId: string) {
  return doc(collection(db, "rooms", roomId, "seasons"));
}

export function buildSeasonData(resolved: ResolvedSeason, ratingScale: RatingScale) {
  return {
    name: resolved.name,
    startedAt: serverTimestamp(),
    endsAt: resolved.endsAt ? Timestamp.fromDate(resolved.endsAt) : null,
    endedAt: null,
    voteGraceDays: resolved.voteGraceDays,
    ratingScale,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

/** Starts a new season and points the room at it, atomically. */
export async function startSeason(
  roomId: string,
  ratingScale: RatingScale,
  resolved: ResolvedSeason,
): Promise<string> {
  const seasonRef = newSeasonRef(roomId);
  const batch = writeBatch(db);
  batch.set(seasonRef, buildSeasonData(resolved, ratingScale));
  batch.update(doc(db, "rooms", roomId), {
    currentSeasonId: seasonRef.id,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return seasonRef.id;
}

const BATCH_LIMIT = 400;

/**
 * Turns on seasons for a legacy room (created before seasons existed): its
 * existing items are stamped with the first season's id *before* the room
 * switches over, so the feed never loses items halfway.
 */
export async function activateSeasons(
  roomId: string,
  ratingScale: RatingScale,
  resolved: ResolvedSeason,
): Promise<string> {
  const seasonRef = newSeasonRef(roomId);

  const itemsSnap = await getDocs(collection(db, "rooms", roomId, "items"));
  for (let i = 0; i < itemsSnap.docs.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    itemsSnap.docs.slice(i, i + BATCH_LIMIT).forEach((itemDoc) => {
      batch.update(itemDoc.ref, { seasonId: seasonRef.id });
    });
    await batch.commit();
  }

  const batch = writeBatch(db);
  batch.set(seasonRef, buildSeasonData(resolved, ratingScale));
  batch.update(doc(db, "rooms", roomId), {
    currentSeasonId: seasonRef.id,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return seasonRef.id;
}

/** Manual close: effective immediately, ignores the voting grace period. */
export async function closeSeasonNow(roomId: string, seasonId: string): Promise<void> {
  await updateDoc(doc(db, "rooms", roomId, "seasons", seasonId), {
    endedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Changes the end of the current season. Also reopens it: a manual close
 * (`endedAt`) is cleared, and a new future end revives one that expired.
 */
export async function updateSeasonEnd(
  roomId: string,
  seasonId: string,
  input: { endsAt: Date | null; voteGraceDays: number },
): Promise<void> {
  await updateDoc(doc(db, "rooms", roomId, "seasons", seasonId), {
    endsAt: input.endsAt ? Timestamp.fromDate(input.endsAt) : null,
    endedAt: null,
    voteGraceDays: input.voteGraceDays,
    updatedAt: serverTimestamp(),
  });
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

function toSeason(snapshot: DocumentSnapshot): Season {
  const data = snapshot.data({ serverTimestamps: "estimate" }) as Omit<Season, "id">;
  return { id: snapshot.id, ...data };
}

function startedAtMs(season: Season): number {
  return season.startedAt?.toMillis() ?? Number.MAX_SAFE_INTEGER;
}

/** All seasons of a room, newest first. */
export function useSeasons(roomId: string | undefined) {
  const [state, setState] = useState<{ roomId: string | null; seasons: Season[] }>({
    roomId: null,
    seasons: [],
  });

  useEffect(() => {
    if (!roomId) return;

    return subscribeWithRetry<QuerySnapshot>(
      (onNext, onErr) => onSnapshot(collection(db, "rooms", roomId, "seasons"), onNext, onErr),
      (snapshot) => {
        const seasons = snapshot.docs
          .map((d) => toSeason(d))
          .sort((a, b) => startedAtMs(b) - startedAtMs(a));
        setState({ roomId, seasons });
      },
      () => setState({ roomId, seasons: [] }),
    );
  }, [roomId]);

  const ready = !!roomId && state.roomId === roomId;
  return { seasons: ready ? state.seasons : [], loading: !!roomId && !ready };
}

/** A single season, e.g. for the room card in "Minhas Salas". */
export function useSeason(roomId: string | undefined, seasonId: string | null | undefined) {
  const [state, setState] = useState<{ key: string | null; season: Season | null }>({
    key: null,
    season: null,
  });

  useEffect(() => {
    if (!roomId || !seasonId) return;
    const key = `${roomId}/${seasonId}`;

    return subscribeWithRetry<DocumentSnapshot>(
      (onNext, onErr) => onSnapshot(doc(db, "rooms", roomId, "seasons", seasonId), onNext, onErr),
      (snapshot) => setState({ key, season: snapshot.exists() ? toSeason(snapshot) : null }),
      () => setState({ key, season: null }),
    );
  }, [roomId, seasonId]);

  const key = roomId && seasonId ? `${roomId}/${seasonId}` : null;
  return key && state.key === key ? state.season : null;
}
