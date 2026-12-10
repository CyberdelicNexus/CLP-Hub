"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Power, PowerOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PLAN_RESPONSE_STATUSES, summarizeFollowUp, type PlanResponseStatus } from "@/domain/control-followup";
import { cn } from "@/lib/utils";
import {
  recordPlanReminderAction,
  setCohortPlanActiveAction,
  setPlanFollowUpAction,
  setPlanResponseAction,
} from "./plan-actions";

/**
 * The control group's three touch points (D-158): an explicit switch for the
 * automatic emails, whether each planned message is followed up, and the
 * per-member "respondido / sin respuesta" grid with the WhatsApp reminder to
 * copy. The Hub sends no WhatsApp; a person copies, sends and records it.
 */

function reportError(result: { ok: boolean; error?: string }, errors: Record<string, string>, ok?: string) {
  if (result.ok) {
    if (ok) toast.success(ok);
  } else {
    toast.error(errors[result.error ?? "failed"] ?? errors.failed);
  }
}

export function PlanActivation({
  cohortId,
  activatedLabel,
  automaticCount,
  memberCount,
  canManage,
  labels,
}: {
  cohortId: string;
  /** "Activados el 3 dic. por Jose", or null when off. */
  activatedLabel: string | null;
  automaticCount: number;
  memberCount: number;
  canManage: boolean;
  labels: {
    off: string;
    offHelp: string;
    activate: string;
    deactivate: string;
    confirmTitle: string;
    confirmBody: string;
    confirm: string;
    cancel: string;
    errors: Record<string, string>;
  };
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const active = activatedLabel !== null;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl p-3",
        active ? "bg-surface-mint text-surface-mint-ink" : "bg-surface-peach text-surface-peach-ink",
      )}
    >
      {active ? <Power className="size-4" aria-hidden /> : <PowerOff className="size-4" aria-hidden />}
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium">{active ? activatedLabel : labels.off}</p>
        {active ? null : <p className="text-xs opacity-80">{labels.offHelp}</p>}
      </div>
      {canManage ? (
        active ? (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => reportError(await setCohortPlanActiveAction(cohortId, false), labels.errors))
            }
          >
            {labels.deactivate}
          </Button>
        ) : (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button size="sm" />}>{labels.activate}</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{labels.confirmTitle}</DialogTitle>
              </DialogHeader>
              <p className="text-sm leading-relaxed">
                {labels.confirmBody
                  .replace("{emails}", String(automaticCount))
                  .replace("{members}", String(memberCount))}
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                  {labels.cancel}
                </Button>
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await setCohortPlanActiveAction(cohortId, true);
                      reportError(result, labels.errors);
                      if (result.ok) setOpen(false);
                    })
                  }
                >
                  {labels.confirm}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        )
      ) : null}
    </div>
  );
}

/** Under a planned message: follow it up, and which WhatsApp reminds. */
export function PlanFollowUpSettings({
  planId,
  expectsResponse,
  reminderTemplateId,
  options,
  canManage,
  labels,
}: {
  planId: string;
  expectsResponse: boolean;
  reminderTemplateId: string | null;
  options: { id: string; label: string }[];
  canManage: boolean;
  labels: { track: string; reminder: string; none: string; saved: string; errors: Record<string, string> };
}) {
  const [pending, startTransition] = useTransition();
  if (!canManage) return null;
  const save = (next: { expectsResponse: boolean; reminderTemplateId: string | null }) =>
    startTransition(async () => reportError(await setPlanFollowUpAction({ planId, ...next }), labels.errors, labels.saved));

  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-foreground/5 pt-2 text-xs">
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={expectsResponse}
          disabled={pending}
          onChange={(e) => save({ expectsResponse: e.target.checked, reminderTemplateId })}
          className="size-3.5"
        />
        {labels.track}
      </label>
      {expectsResponse ? (
        <label className="flex min-w-0 items-center gap-1.5">
          <span className="text-muted-foreground">{labels.reminder}</span>
          <select
            value={reminderTemplateId ?? ""}
            disabled={pending}
            onChange={(e) => save({ expectsResponse, reminderTemplateId: e.target.value || null })}
            className="h-7 max-w-64 min-w-0 rounded-md border border-input bg-card px-1.5 text-xs"
          >
            <option value="">{labels.none}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}

export interface FollowUpEntry {
  planId: string;
  name: string;
  sendAtLabel: string;
  hasReminder: boolean;
}

export interface FollowUpRow {
  participantId: string;
  code: string;
  fullName: string | null;
}

export function FollowUpGrid({
  entries,
  members,
  cells,
  reminders,
  canManage,
  labels,
}: {
  entries: FollowUpEntry[];
  members: FollowUpRow[];
  /** `${planId}:${participantId}` */
  cells: Record<string, { status: PlanResponseStatus; remindersSent: number; lastReminderLabel: string | null }>;
  /** `${planId}:${participantId}` → the reminder text, rendered for that person. */
  reminders: Record<string, string>;
  canManage: boolean;
  labels: {
    member: string;
    status: Record<PlanResponseStatus, string>;
    reminders: string;
    lastReminder: string;
    copyReminder: string;
    copied: string;
    noReminder: string;
    summary: string;
    noMembers: string;
    errors: Record<string, string>;
  };
}) {
  if (members.length === 0) return <p className="text-sm text-muted-foreground">{labels.noMembers}</p>;
  return (
    <div className="space-y-5">
      {entries.map((entry) => {
        const rowCells = members.map(
          (m) => cells[`${entry.planId}:${m.participantId}`] ?? { status: "PENDING" as const, remindersSent: 0, lastReminderLabel: null },
        );
        const summary = summarizeFollowUp(rowCells);
        return (
          <section key={entry.planId} className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="text-sm font-medium">
                {entry.name} <span className="text-xs font-normal text-muted-foreground" data-numeric>· {entry.sendAtLabel}</span>
              </h4>
              <p className="text-xs text-muted-foreground" data-numeric>
                {labels.summary
                  .replace("{responded}", String(summary.RESPONDED))
                  .replace("{pending}", String(summary.PENDING))
                  .replace("{none}", String(summary.NO_RESPONSE))}
              </p>
            </div>
            <div className="overflow-x-auto rounded-xl ring-1 ring-foreground/10">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-left text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">{labels.member}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{labels.status.PENDING} / {labels.status.RESPONDED}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{labels.reminders}</th>
                    <th scope="col" className="px-3 py-2"><span className="sr-only">{labels.copyReminder}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m, i) => (
                    <FollowUpCellRow
                      key={m.participantId}
                      planId={entry.planId}
                      member={m}
                      cell={rowCells[i]}
                      reminderText={entry.hasReminder ? (reminders[`${entry.planId}:${m.participantId}`] ?? null) : null}
                      canManage={canManage}
                      labels={labels}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

function FollowUpCellRow({
  planId,
  member,
  cell,
  reminderText,
  canManage,
  labels,
}: {
  planId: string;
  member: FollowUpRow;
  cell: { status: PlanResponseStatus; remindersSent: number; lastReminderLabel: string | null };
  reminderText: string | null;
  canManage: boolean;
  labels: Parameters<typeof FollowUpGrid>[0]["labels"];
}) {
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const tone =
    cell.status === "RESPONDED" ? "text-status-success-fg" : cell.status === "NO_RESPONSE" ? "text-status-critical-fg" : "";

  return (
    <tr className="border-t border-border">
      <td className="px-3 py-2">
        <span className="font-medium" data-numeric>{member.code}</span>
        {member.fullName ? <span className="ml-1.5 text-muted-foreground">{member.fullName}</span> : null}
      </td>
      <td className="px-3 py-2">
        {canManage ? (
          <select
            value={cell.status}
            disabled={pending}
            aria-label={`${member.code}`}
            onChange={(e) =>
              startTransition(async () =>
                reportError(
                  await setPlanResponseAction({ planId, participantId: member.participantId, status: e.target.value }),
                  labels.errors,
                ),
              )
            }
            className={cn("h-7 rounded-md border border-input bg-card px-1.5 text-xs", tone)}
          >
            {PLAN_RESPONSE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {labels.status[s]}
              </option>
            ))}
          </select>
        ) : (
          <span className={tone}>{labels.status[cell.status]}</span>
        )}
      </td>
      <td className="px-3 py-2 text-muted-foreground" data-numeric>
        {cell.remindersSent}
        {cell.lastReminderLabel ? ` · ${labels.lastReminder.replace("{date}", cell.lastReminderLabel)}` : ""}
      </td>
      <td className="px-3 py-2 text-right">
        {cell.status === "RESPONDED" ? null : reminderText === null ? (
          <span className="text-muted-foreground">{labels.noReminder}</span>
        ) : canManage ? (
          <Button
            size="xs"
            variant="outline"
            className="gap-1"
            disabled={pending}
            title={reminderText}
            onClick={() => {
              navigator.clipboard
                .writeText(reminderText)
                .then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                  startTransition(async () =>
                    reportError(
                      await recordPlanReminderAction({ planId, participantId: member.participantId }),
                      labels.errors,
                    ),
                  );
                })
                .catch(() => {
                  /* Clipboard permission denied: nothing recorded. */
                });
            }}
          >
            {copied ? <Check className="size-3" aria-hidden /> : <Copy className="size-3" aria-hidden />}
            {copied ? labels.copied : labels.copyReminder}
          </Button>
        ) : null}
      </td>
    </tr>
  );
}
