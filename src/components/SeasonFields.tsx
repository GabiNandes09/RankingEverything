"use client";

import {
  VOTE_GRACE_OPTIONS,
  type SeasonEndMode,
  type SeasonFormValues,
} from "@/lib/seasons";
import { Field, Input } from "@/components/ui/Input";

interface SeasonFieldsProps {
  values: SeasonFormValues;
  onChange: (values: SeasonFormValues) => void;
  /** Hide the name input (editing the end of an existing season keeps its name). */
  showName?: boolean;
}

const MODES: { mode: SeasonEndMode; icon: string; label: string; description: string }[] = [
  {
    mode: "calendar-year",
    icon: "📅",
    label: "Ano civil",
    description: "De 1/jan a 31/dez do ano escolhido",
  },
  {
    mode: "custom",
    icon: "🗓️",
    label: "Data personalizada",
    description: "Você escolhe o último dia",
  },
  {
    mode: "none",
    icon: "♾️",
    label: "Sem fim",
    description: "Só termina quando você encerrar",
  },
];

export function SeasonFields({ values, onChange, showName = true }: SeasonFieldsProps) {
  function patch(partial: Partial<SeasonFormValues>) {
    onChange({ ...values, ...partial });
  }

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm text-muted">Fim da temporada</legend>
        {MODES.map((option) => {
          const checked = values.mode === option.mode;
          return (
            <button
              key={option.mode}
              type="button"
              onClick={() => patch({ mode: option.mode })}
              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                checked
                  ? "border-gold/50 bg-gold/10"
                  : "border-border bg-background-elevated-2 hover:border-foreground/20"
              }`}
            >
              <span className="text-xl" aria-hidden>
                {option.icon}
              </span>
              <span className="flex-1">
                <span className="block text-sm font-medium text-foreground">{option.label}</span>
                <span className="block text-xs text-muted">{option.description}</span>
              </span>
              <span
                className={`h-4 w-4 shrink-0 rounded-full border-2 ${
                  checked ? "border-gold bg-gold" : "border-border"
                }`}
              />
            </button>
          );
        })}
      </fieldset>

      {values.mode === "calendar-year" && (
        <Field label="Ano">
          <Input
            type="number"
            inputMode="numeric"
            min={2000}
            max={2100}
            value={values.year}
            onChange={(event) => patch({ year: event.target.value })}
            placeholder="2026"
          />
        </Field>
      )}

      {values.mode !== "calendar-year" && showName && (
        <Field label="Nome da temporada">
          <Input
            value={values.name}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder="Especial Oscar"
            maxLength={40}
          />
        </Field>
      )}

      {values.mode === "custom" && (
        <Field label="Último dia da temporada">
          <Input
            type="date"
            value={values.endDate}
            onChange={(event) => patch({ endDate: event.target.value })}
          />
        </Field>
      )}

      {values.mode !== "none" && (
        <Field label="Carência pra votar depois do fim">
          <select
            value={values.voteGraceDays}
            onChange={(event) => patch({ voteGraceDays: Number(event.target.value) })}
            className="h-11 rounded-xl border border-border bg-background-elevated-2 px-3.5 text-base text-foreground outline-none transition-colors focus:border-gold/50 focus:ring-2 focus:ring-gold/20"
          >
            {VOTE_GRACE_OPTIONS.map((days) => (
              <option key={days} value={days}>
                {days === 0 ? "Sem carência" : `${days} dias`}
              </option>
            ))}
          </select>
          <span className="text-xs text-muted/80">
            Depois do fim não dá mais pra adicionar itens, mas dá pra votar durante a carência.
            Horário de Brasília.
          </span>
        </Field>
      )}
    </div>
  );
}
