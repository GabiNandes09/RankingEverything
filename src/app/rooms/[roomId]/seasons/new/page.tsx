"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRoom, useRoomMembership } from "@/lib/rooms";
import {
  activateSeasons,
  currentBrazilYear,
  defaultSeasonFormValues,
  resolveSeasonForm,
  startSeason,
  useSeasonStatus,
  useSeasons,
  type SeasonFormValues,
} from "@/lib/seasons";
import { SeasonFields } from "@/components/SeasonFields";
import { BackLink, PageTitle } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { PageLoading } from "@/components/ui/Spinner";

export default function NewSeasonPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user, loading: authLoading, isMaster } = useAuth();
  const router = useRouter();

  const { member, loading: memberLoading } = useRoomMembership(roomId, user?.uid);
  const canManage = member?.role === "owner" || isMaster;
  const canAccess = !!member || isMaster;

  const { room, loading: roomLoading } = useRoom(roomId, canAccess);
  const { seasons, loading: seasonsLoading } = useSeasons(canAccess ? roomId : undefined);

  const currentSeason = seasons.find((s) => s.id === room?.currentSeasonId) ?? null;
  const status = useSeasonStatus(currentSeason);

  // A room created before seasons existed: this form turns them on and
  // adopts its existing items into the first season.
  const isLegacy = !!room && !room.currentSeasonId;
  const canStart = isLegacy || (!!currentSeason && status.phase === "ended");

  const [edited, setEdited] = useState<SeasonFormValues | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loading = authLoading || memberLoading || roomLoading || seasonsLoading;

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!loading && user && (!canManage || !room || !canStart)) {
      router.replace(`/rooms/${roomId}`);
    }
  }, [loading, user, canManage, room, canStart, roomId, router]);

  if (loading || !user || !room || !canManage || !canStart) {
    return <PageLoading />;
  }

  // Suggest the year after a calendar-year season ("2026" -> "2027"), but
  // never one that already ended.
  const previousYear = currentSeason && /^\d{4}$/.test(currentSeason.name)
    ? Number(currentSeason.name)
    : null;
  const suggested = defaultSeasonFormValues(
    previousYear ? Math.max(previousYear + 1, currentBrazilYear()) : currentBrazilYear(),
  );
  const values = edited ?? suggested;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!room) return;

    const resolved = resolveSeasonForm(values);
    if (!resolved.ok) {
      setError(resolved.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (isLegacy) {
        await activateSeasons(roomId, room.ratingScale, resolved);
      } else {
        await startSeason(roomId, room.ratingScale, resolved);
      }
      router.push(`/rooms/${roomId}`);
    } catch {
      setError("Não foi possível criar a temporada. Tente novamente.");
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12">
      <BackLink href={`/rooms/${roomId}`}>Voltar pra sala</BackLink>
      <PageTitle
        subtitle={
          isLegacy
            ? "Os itens que já existem entram nessa primeira temporada."
            : "Começa vazia: o ranking anterior fica guardado no histórico."
        }
      >
        {isLegacy ? "📅 Ativar Temporadas" : "🏁 Nova Temporada"}
      </PageTitle>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <SeasonFields values={values} onChange={setEdited} />

        {error && <p className="text-sm text-danger">{error}</p>}

        <Button type="submit" disabled={submitting} className="mt-2">
          {submitting ? "Salvando..." : isLegacy ? "Ativar temporadas" : "Iniciar temporada"}
        </Button>
      </form>
    </div>
  );
}
