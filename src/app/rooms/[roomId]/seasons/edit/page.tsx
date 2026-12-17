"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth-context";
import { useRoom, useRoomMembership } from "@/lib/rooms";
import {
  resolveSeasonForm,
  seasonToFormValues,
  updateSeasonEnd,
  useSeasonStatus,
  useSeasons,
  type SeasonFormValues,
} from "@/lib/seasons";
import { SeasonFields } from "@/components/SeasonFields";
import { BackLink, PageTitle } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { PageLoading } from "@/components/ui/Spinner";

export default function EditSeasonEndPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user, loading: authLoading, isMaster } = useAuth();
  const router = useRouter();

  const { member, loading: memberLoading } = useRoomMembership(roomId, user?.uid);
  const canManage = member?.role === "owner" || isMaster;
  const canAccess = !!member || isMaster;

  const { room, loading: roomLoading } = useRoom(roomId, canAccess);
  const { seasons, loading: seasonsLoading } = useSeasons(canAccess ? roomId : undefined);

  // Only the room's current season can be changed (older ones stay as they ended).
  const season = seasons.find((s) => s.id === room?.currentSeasonId) ?? null;
  const status = useSeasonStatus(season);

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
    if (!loading && user && (!canManage || !season)) {
      router.replace(`/rooms/${roomId}`);
    }
  }, [loading, user, canManage, season, roomId, router]);

  if (loading || !user || !canManage || !season) {
    return <PageLoading />;
  }

  const values = edited ?? seasonToFormValues(season);
  const isReopening = status.phase === "ended";

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!season) return;

    const resolved = resolveSeasonForm(values);
    if (!resolved.ok) {
      setError(resolved.error);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await updateSeasonEnd(roomId, season.id, {
        endsAt: resolved.endsAt,
        voteGraceDays: resolved.voteGraceDays,
      });
      router.push(`/rooms/${roomId}`);
    } catch {
      setError("Não foi possível salvar. Tente novamente.");
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12">
      <BackLink href={`/rooms/${roomId}`}>Voltar pra sala</BackLink>
      <PageTitle
        subtitle={
          isReopening
            ? `A temporada ${season.name} já terminou. Definir um novo fim (ou remover o fim) reabre a temporada.`
            : `Temporada ${season.name}`
        }
      >
        {isReopening ? "🔓 Reabrir Temporada" : "⏳ Editar Fim"}
      </PageTitle>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <SeasonFields values={values} onChange={setEdited} showName={false} />

        {error && <p className="text-sm text-danger">{error}</p>}

        <Button type="submit" disabled={submitting} className="mt-2">
          {submitting ? "Salvando..." : isReopening ? "Reabrir temporada" : "Salvar"}
        </Button>
      </form>
    </div>
  );
}
