"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setParticipantCodeAction } from "../actions";

/**
 * The participant's code, editable in place (D-157). The team's cohort code
 * (P011, C021...) is usually filled in when someone joins a cohort; this is
 * for typing or correcting it by hand.
 */
export function ParticipantCodeEditor({
  participantId,
  code,
  canEdit,
  labels,
}: {
  participantId: string;
  code: string;
  canEdit: boolean;
  labels: { edit: string; save: string; cancel: string; saved: string; help: string; errors: Record<string, string> };
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(code);
  const [pending, startTransition] = useTransition();

  if (!editing) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span data-numeric>{code}</span>
        {canEdit ? (
          <button
            type="button"
            onClick={() => {
              setValue(code);
              setEditing(true);
            }}
            aria-label={labels.edit}
            className="rounded p-0.5 text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Pencil className="size-3" aria-hidden />
          </button>
        ) : null}
      </span>
    );
  }

  return (
    <form
      className="flex flex-wrap items-center gap-1.5 normal-case"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const result = await setParticipantCodeAction(participantId, value);
          if (result.ok) {
            toast.success(labels.saved);
            setEditing(false);
          } else {
            toast.error(labels.errors[result.error ?? "failed"] ?? labels.errors.failed);
          }
        });
      }}
    >
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value.toUpperCase())}
        maxLength={24}
        aria-label={labels.edit}
        className="h-7 w-32 font-mono text-xs"
        autoFocus
      />
      <Button type="submit" size="xs" disabled={pending}>
        {labels.save}
      </Button>
      <Button type="button" size="xs" variant="outline" onClick={() => setEditing(false)}>
        {labels.cancel}
      </Button>
      <span className="w-full text-[0.7rem] font-normal tracking-normal text-muted-foreground">{labels.help}</span>
    </form>
  );
}
