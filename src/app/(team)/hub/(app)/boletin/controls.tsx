"use client";

import { useState, useTransition } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { exportNewsletterAction, removeSubscriberAction } from "./actions";
import { createIssueAction } from "./issue-actions";

/** Downloads the confirmed list as CSV (D-167). The export is audited on the server. */
export function ExportButton({
  labels,
}: {
  labels: { export: string; exporting: string; exported: string; errors: Record<string, string> };
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      className="gap-1.5"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await exportNewsletterAction();
          if (!result.ok || !result.csv) {
            toast.error(labels.errors[result.ok ? "failed" : result.error] ?? labels.errors.failed);
            return;
          }
          // A BOM so spreadsheet apps read the accents as UTF-8.
          const blob = new Blob(["﻿", result.csv], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = result.filename ?? "boletin.csv";
          a.click();
          URL.revokeObjectURL(url);
          toast.success(labels.exported);
        })
      }
    >
      <Download className="size-3.5" aria-hidden />
      {pending ? labels.exporting : labels.export}
    </Button>
  );
}

/** Takes one address off the list, after a second click. Deletes the row. */
export function RemoveButton({
  id,
  labels,
}: {
  id: string;
  labels: { remove: string; confirm: string; removed: string; errors: Record<string, string> };
}) {
  const [armed, setArmed] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant={armed ? "destructive" : "ghost"}
      className="gap-1.5"
      disabled={pending}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        startTransition(async () => {
          const result = await removeSubscriberAction(id);
          if (result.ok) toast.success(labels.removed);
          else toast.error(labels.errors[result.error] ?? labels.errors.failed);
          setArmed(false);
        });
      }}
    >
      <Trash2 className="size-3.5" aria-hidden />
      {armed ? labels.confirm : labels.remove}
    </Button>
  );
}

/** Creates a draft issue and opens it (D-174). */
export function NewIssueButton({ labels }: { labels: { create: string; creating: string; errors: Record<string, string> } }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      className="gap-1.5"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await createIssueAction();
          // Success redirects; only a refusal comes back.
          if (result && !result.ok) toast.error(labels.errors[result.error] ?? labels.errors.failed);
        })
      }
    >
      <Plus className="size-3.5" aria-hidden />
      {pending ? labels.creating : labels.create}
    </Button>
  );
}
