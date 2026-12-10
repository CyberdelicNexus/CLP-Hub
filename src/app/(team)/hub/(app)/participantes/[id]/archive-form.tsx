"use client";

import { useActionState, useState } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setArchivedAction, type OpState } from "../actions";

const initial: OpState = { error: null };

/**
 * Archive a participant, or bring them back (D-162). Archiving asks once
 * more, saying what it does — leaves the lists, the cohort and anything
 * planned — because the cohort and the cancelled messages do not come back
 * on their own when it is undone.
 */
export function ArchiveParticipantForm({
  participantId,
  archived,
  labels,
}: {
  participantId: string;
  archived: boolean;
  labels: {
    archive: string;
    unarchive: string;
    confirmBody: string;
    confirm: string;
    cancel: string;
    errors: Record<string, string>;
  };
}) {
  const [state, action, pending] = useActionState(setArchivedAction, initial);
  const [confirming, setConfirming] = useState(false);

  if (archived) {
    return (
      <form action={action} className="flex items-center gap-2">
        <input type="hidden" name="participantId" value={participantId} />
        <input type="hidden" name="archived" value="off" />
        <Button type="submit" size="sm" variant="outline" className="gap-1.5 rounded-lg" disabled={pending}>
          <ArchiveRestore className="size-3.5" aria-hidden />
          {labels.unarchive}
        </Button>
        {state.error ? <p className="text-xs text-destructive">{labels.errors[state.error] ?? state.error}</p> : null}
      </form>
    );
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="gap-1.5 rounded-lg"
        onClick={() => setConfirming(true)}
      >
        <Archive className="size-3.5" aria-hidden />
        {labels.archive}
      </Button>
    );
  }

  return (
    <form action={action} className="max-w-sm space-y-2 rounded-xl bg-muted/60 p-3">
      <input type="hidden" name="participantId" value={participantId} />
      <input type="hidden" name="archived" value="on" />
      <p className="text-xs leading-relaxed text-muted-foreground">{labels.confirmBody}</p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="destructive" className="rounded-lg" disabled={pending}>
          {labels.confirm}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="rounded-lg" onClick={() => setConfirming(false)}>
          {labels.cancel}
        </Button>
      </div>
      {state.error ? <p className="text-xs text-destructive">{labels.errors[state.error] ?? state.error}</p> : null}
    </form>
  );
}
