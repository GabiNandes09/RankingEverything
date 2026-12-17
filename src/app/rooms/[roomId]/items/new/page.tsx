"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { addItem } from "@/lib/items";
import { useRoom, useRoomMembership } from "@/lib/rooms";
import { useSeasonStatus, useSeasons } from "@/lib/seasons";
import { BackLink, PageTitle } from "@/components/ui/PageHeader";
import { ItemForm, type ItemFormValues } from "@/components/ItemForm";
import { PageLoading } from "@/components/ui/Spinner";

export default function NewItemPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { user, loading: authLoading, isMaster } = useAuth();
  const router = useRouter();
  const { member, loading: memberLoading } = useRoomMembership(roomId, user?.uid);
  const canAccess = !!member || isMaster;
  const { room, loading: roomLoading } = useRoom(roomId, canAccess);
  const { seasons, loading: seasonsLoading } = useSeasons(canAccess ? roomId : undefined);

  // New items always go into the room's current season, and only while it
  // still accepts items (a room without seasons accepts them freely).
  const currentSeasonId = room?.currentSeasonId ?? null;
  const currentSeason = seasons.find((s) => s.id === currentSeasonId) ?? null;
  const seasonStatus = useSeasonStatus(currentSeason);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [authLoading, user, router]);

  const canAdd =
    (member?.role === "owner" || member?.role === "admin" || isMaster) &&
    seasonStatus.acceptsItems;
  const loading = authLoading || memberLoading || roomLoading || seasonsLoading;

  useEffect(() => {
    if (!loading && !canAdd) {
      router.replace(`/rooms/${roomId}`);
    }
  }, [loading, canAdd, roomId, router]);

  if (loading || !user || !canAdd) {
    return <PageLoading />;
  }

  async function handleSubmit(values: ItemFormValues) {
    if (!user) return;
    await addItem(roomId, user, values, currentSeasonId);
    router.push(`/rooms/${roomId}`);
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12">
      <BackLink href={`/rooms/${roomId}`}>Voltar pra sala</BackLink>
      <PageTitle subtitle="O que vamos rankear dessa vez?">🎞️ Adicionar Item</PageTitle>

      <ItemForm
        submitLabel="Adicionar item"
        submittingLabel="Adicionando..."
        onSubmit={handleSubmit}
      />
    </div>
  );
}
