"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { updateItem, useItem } from "@/lib/items";
import { useRoomMembership } from "@/lib/rooms";
import { useSeasonStatus, useSeasons } from "@/lib/seasons";
import { BackLink, PageTitle } from "@/components/ui/PageHeader";
import { ItemForm, type ItemFormValues } from "@/components/ItemForm";
import { PageLoading } from "@/components/ui/Spinner";

export default function EditItemPage() {
  const { roomId, itemId } = useParams<{ roomId: string; itemId: string }>();
  const { user, loading: authLoading, isMaster } = useAuth();
  const router = useRouter();
  const { member, loading: memberLoading } = useRoomMembership(roomId, user?.uid);
  const { item, loading: itemsLoading } = useItem(roomId, itemId);
  const { seasons, loading: seasonsLoading } = useSeasons(roomId);

  // Closed seasons are read-only; items of legacy rooms have no season.
  const season = item?.seasonId ? (seasons.find((s) => s.id === item.seasonId) ?? null) : null;
  const seasonStatus = useSeasonStatus(season);
  const canEdit =
    (member?.role === "owner" || member?.role === "admin" || isMaster) &&
    seasonStatus.acceptsItems;

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [authLoading, user, router]);

  const loading = authLoading || memberLoading || itemsLoading || seasonsLoading;

  useEffect(() => {
    if (!loading && !canEdit) {
      router.replace(`/rooms/${roomId}/items/${itemId}`);
    }
  }, [loading, canEdit, roomId, itemId, router]);

  if (loading || !user || !canEdit) {
    return <PageLoading />;
  }

  if (!item) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-muted">Item não encontrado.</p>
        <BackLink href={`/rooms/${roomId}`}>Voltar pra sala</BackLink>
      </div>
    );
  }

  async function handleSubmit(values: ItemFormValues) {
    await updateItem(roomId, itemId, values);
    router.push(`/rooms/${roomId}/items/${itemId}`);
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-12">
      <BackLink href={`/rooms/${roomId}/items/${itemId}`}>Voltar pro item</BackLink>
      <PageTitle subtitle="Os votos existentes continuam valendo.">✏️ Editar Item</PageTitle>

      <ItemForm
        initialValues={{
          title: item.title,
          imageUrl: item.imageUrl,
          eventDate: item.eventDate,
        }}
        submitLabel="Salvar alterações"
        submittingLabel="Salvando..."
        onSubmit={handleSubmit}
      />
    </div>
  );
}
