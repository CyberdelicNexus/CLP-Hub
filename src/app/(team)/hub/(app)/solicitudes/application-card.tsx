"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, ClipboardCheck, Mail, MailCheck, Phone, Send } from "lucide-react";
import { toast } from "sonner";
import { APPLICATION_TONES, ApplicationStatusBadge } from "@/components/team/application-status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  APPLICATION_STATUS_TRANSITIONS,
  CARD_APPLICATION_STATUSES,
  type ApplicationStatus,
} from "@/domain/recruitment";
import { TEAM_BASE_PATH } from "@/domain/navigation";
import { cn } from "@/lib/utils";
import type { ApplicationCardRow } from "@/services/recruitment";
import {
  CloseScreeningForm,
  CompleteScreeningForm,
  type ReasonOption,
} from "../participantes/participant-forms";
import { moveApplicationStatus, recordEvaluationAction, sendEvaluationEmailAction } from "./actions";

/** One evaluation email, as configured, for the preview (D-156). */
export interface EvaluationEmailPreview {
  subject: string;
  body: string;
}

/** Everything the card says, resolved on the server so this stays message-free. */
export interface ApplicationCardLabels {
  statusLabels: Record<ApplicationStatus, string>;
  screeningStatusLabels: Record<string, string>;
  eligibilityLabels: Record<string, string>;
  statusLabel: string;
  noTransitions: string;
  /** D-155: the "No continúa" dialog. */
  decline: {
    title: string;
    boundary: string;
    reason: string;
    other: string;
    otherPlaceholder: string;
    confirm: string;
    cancel: string;
    noReasons: string;
  };
  recorded: string;
  reasonShown: string;
  /** D-156: the email button. */
  email: {
    sendContinue: string;
    sendDecline: string;
    /** D-168: "Incompleta", the questionnaire reminder. */
    sendReminder: string;
    previewTitle: string;
    previewHelp: string;
    /** D-163: editing the wording in the preview. */
    subjectLabel: string;
    bodyLabel: string;
    editedNote: string;
    reset: string;
    send: string;
    sent: string;
    sentOn: string;
    noEmail: string;
    notConfigured: string;
    errors: Record<string, string>;
  };
  screeningOn: string;
  screeningResult: string;
  recordResult: string;
  recordResultTitle: string;
  recordResultBoundary: string;
  noResultTitle: string;
  openParticipant: string;
  submitting: string;
  statusErrors: Record<string, string>;
  screeningErrors: Record<string, string>;
  completeForm: {
    submit: string;
    submitting: string;
    result: string;
    reference: string;
    referenceHelp: string;
    reason: string;
    reasonRequiredHint: string;
    reasonNote: string;
    reasonNoteHelp: string;
    reasonNoneConfigured: string;
  };
  closeOptions: { value: string; label: string }[];
  results: { value: string; label: string }[];
}

/**
 * The card's edge-glow colour (2026-11-09): its status badge's colour, so the
 * light also says where the application is. Neutral statuses have no colour of
 * their own and keep the default brand glow (null).
 */
export function applicationGlowColor(status: ApplicationStatus): string | null {
  const tone = APPLICATION_TONES[status];
  return tone === "neutral" ? null : `var(--status-${tone}-fg)`;
}

/**
 * One application as a card (2026-10-28: "all should be manageable in the
 * applications cards"). Three steps live on it, each appearing once the one
 * before has happened:
 *
 *   1. the application's status, as a dropdown of the moves the domain allows
 *      (`moveApplicationStatus`, the kanban's call and audit row);
 *   2. once it passes to screening, a date to book the screening
 *      (`scheduleScreeningAction`, the participant page's own action);
 *   3. once a screening is booked, a button opening the result form in a
 *      modal (`CompleteScreeningForm` / `CloseScreeningForm`, reused as-is).
 *
 * The result is typed by staff, never worked out here (CLAUDE.md rule 3).
 * The card itself opens the PARTICIPANT, not the application detail: the
 * application holds only the basic data, and the participant page is where
 * anything else is managed. A stretched link on the code makes the whole card
 * clickable without nesting the controls inside a link.
 */
export function ApplicationCard({
  row,
  includeContact,
  canManageApplication,
  canManageScreening,
  reasons,
  labels,
  timeZone,
  emails,
  canSendEmail,
  compact = false,
}: {
  row: ApplicationCardRow;
  includeContact: boolean;
  canManageApplication: boolean;
  canManageScreening: boolean;
  reasons: ReasonOption[];
  labels: ApplicationCardLabels;
  timeZone: string;
  emails: {
    continue: EvaluationEmailPreview | null;
    decline: EvaluationEmailPreview | null;
    reminder: EvaluationEmailPreview | null;
  };
  canSendEmail: boolean;
  /** Kanban: the column already says the status, so no dropdown. */
  compact?: boolean;
}) {
  const screening = row.screening;
  const scheduled = screening?.status === "SCHEDULED" ? screening : null;
  const emailKind = emailKindFor(row.status);
  const email = emailKind ? emails[emailKind] : null;
  const glowColor = applicationGlowColor(row.status);

  return (
    <article
      // Gallery cards glow like the cohort cards (`.edge-glow`), with the light
      // following the pointer. In the kanban the board's card frame glows instead.
      style={!compact && glowColor ? ({ "--glow-color": glowColor } as React.CSSProperties) : undefined}
      onPointerMove={
        compact
          ? undefined
          : (e) => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty("--glow-x", `${e.clientX - r.left}px`);
              e.currentTarget.style.setProperty("--glow-y", `${e.clientY - r.top}px`);
            }
      }
      className={cn(
        "relative flex min-w-0 flex-col",
        // In the kanban the column's own card frames this one.
        compact
          ? "gap-1.5"
          : "edge-glow gap-3 rounded-2xl bg-card p-4 shadow-soft ring-1 ring-foreground/10 hover:bg-muted/30",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`${TEAM_BASE_PATH}/participantes/${row.participantId}`}
            aria-label={labels.openParticipant.replace("{code}", row.participantCode)}
            data-numeric
            className="rounded text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {row.participantCode}
          </Link>
          {includeContact && row.fullName ? (
            <p className={cn("truncate font-medium", compact ? "text-xs text-muted-foreground" : "text-base")}>
              {row.fullName}
            </p>
          ) : null}
        </div>
        {compact ? null : (
          <ApplicationStatusBadge status={row.status} label={labels.statusLabels[row.status]} />
        )}
      </div>

      {includeContact && !compact && (row.email || row.phone) ? (
        <div className="space-y-0.5 text-xs text-muted-foreground">
          {row.email ? (
            <p className="flex items-center gap-1.5 truncate">
              <Mail className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{row.email}</span>
            </p>
          ) : null}
          {row.phone ? (
            <p className="flex items-center gap-1.5">
              <Phone className="size-3 shrink-0" aria-hidden />
              <span data-numeric>{row.phone}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <p data-numeric className="text-[0.7rem] text-muted-foreground">
        {formatDate(row.submittedAt, timeZone, false)}
      </p>

      {screening ? (
        <p className="flex flex-wrap items-center gap-1.5 text-xs">
          <CalendarClock className="size-3.5 text-muted-foreground" aria-hidden />
          <span data-numeric>
            {labels.screeningOn.replace(
              "{date}",
              screening.scheduledAt ? formatDate(screening.scheduledAt, timeZone, true) : "—",
            )}
          </span>
          <span className="text-muted-foreground">· {labels.screeningStatusLabels[screening.status]}</span>
          {screening.result ? (
            <span className="font-medium">
              · {labels.screeningResult.replace("{result}", labels.eligibilityLabels[screening.result])}
            </span>
          ) : null}
        </p>
      ) : null}

      {row.status === "NOT_PURSUED" && screening?.reasonLabel ? (
        <p className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
          <span className="text-muted-foreground">{labels.reasonShown} </span>
          <span className="font-medium">{screening.reasonLabel}</span>
          {screening.reasonNote ? <span className="text-muted-foreground"> · {screening.reasonNote}</span> : null}
        </p>
      ) : null}

      {/* Controls sit above the stretched link, and keep pointer and key
          presses to themselves so a kanban card does not start a drag. */}
      <div
        className="relative z-10 mt-auto space-y-2 empty:hidden"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {canManageApplication ? (
          <EvaluationSelect
            applicationId={row.id}
            code={row.participantCode}
            status={row.status}
            labels={labels}
            reasons={reasons}
            canRecordResult={canManageScreening}
          />
        ) : null}

        {emailKind && canSendEmail ? (
          <EvaluationEmailButton
            applicationId={row.id}
            kind={emailKind}
            preview={email}
            firstName={firstNameOf(row.fullName)}
            sentAt={row.evaluationEmailSentAt}
            hasEmail={row.hasEmail}
            labels={labels}
            timeZone={timeZone}
          />
        ) : null}

        {scheduled && canManageScreening ? (
          <Dialog>
            <DialogTrigger render={<Button size="sm" variant="outline" className="w-full gap-1.5 rounded-lg" />}>
              <ClipboardCheck className="size-3.5" aria-hidden />
              {labels.recordResult}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{labels.recordResultTitle.replace("{code}", row.participantCode)}</DialogTitle>
              </DialogHeader>
              <p className="text-xs text-muted-foreground">{labels.recordResultBoundary}</p>
              {/* Once saved, the screening is no longer SCHEDULED, the page
                  re-renders without this button, and the dialog goes with it. */}
              <CompleteScreeningForm
                participantId={row.participantId}
                screeningId={scheduled.id}
                results={labels.results}
                reasons={reasons}
                labels={{ ...labels.completeForm, errors: labels.screeningErrors }}
              />
              <div className="space-y-1.5 border-t border-border pt-3">
                <p className="text-xs font-medium text-muted-foreground">{labels.noResultTitle}</p>
                <CloseScreeningForm
                  participantId={row.participantId}
                  screeningId={scheduled.id}
                  options={labels.closeOptions}
                  labels={{
                    submit: labels.completeForm.submit,
                    submitting: labels.submitting,
                    errors: labels.screeningErrors,
                  }}
                />
              </div>
            </DialogContent>
          </Dialog>
        ) : null}
      </div>
    </article>
  );
}

/** The statuses with an email of their own (D-156, D-168). */
function emailKindFor(status: ApplicationStatus): "continue" | "decline" | "reminder" | null {
  if (status === "ACCEPTED_FOR_SCREENING") return "continue";
  if (status === "NOT_PURSUED") return "decline";
  if (status === "INCOMPLETE") return "reminder";
  return null;
}

/**
 * The card's status and email controls on their own, for the participant page
 * (D-170): the same select, "No continúa" dialog, email preview and editing,
 * the same server actions and audit, so a person can be managed from either
 * place.
 */
export function ApplicationEvaluationPanel({
  row,
  canManageApplication,
  canManageScreening,
  canSendEmail,
  reasons,
  labels,
  timeZone,
  emails,
  submittedLabel,
}: {
  row: ApplicationCardRow;
  canManageApplication: boolean;
  canManageScreening: boolean;
  canSendEmail: boolean;
  reasons: ReasonOption[];
  labels: ApplicationCardLabels;
  timeZone: string;
  emails: {
    continue: EvaluationEmailPreview | null;
    decline: EvaluationEmailPreview | null;
    reminder: EvaluationEmailPreview | null;
  };
  /** "Recibida el {date}", with the placeholder left for this component. */
  submittedLabel: string;
}) {
  const emailKind = emailKindFor(row.status);
  const email = emailKind ? emails[emailKind] : null;
  const screening = row.screening;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ApplicationStatusBadge status={row.status} label={labels.statusLabels[row.status]} />
        <span data-numeric className="text-xs text-muted-foreground">
          {submittedLabel.replace("{date}", formatDate(row.submittedAt, timeZone, false))}
        </span>
      </div>
      {row.status === "NOT_PURSUED" && screening?.reasonLabel ? (
        <p className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs">
          <span className="text-muted-foreground">{labels.reasonShown} </span>
          <span className="font-medium">{screening.reasonLabel}</span>
          {screening.reasonNote ? <span className="text-muted-foreground"> · {screening.reasonNote}</span> : null}
        </p>
      ) : null}
      <div className="grid gap-2 sm:max-w-sm">
        {canManageApplication ? (
          <EvaluationSelect
            applicationId={row.id}
            code={row.participantCode}
            status={row.status}
            labels={labels}
            reasons={reasons}
            canRecordResult={canManageScreening}
          />
        ) : null}
        {emailKind && canSendEmail ? (
          <EvaluationEmailButton
            applicationId={row.id}
            kind={emailKind}
            preview={email}
            firstName={firstNameOf(row.fullName)}
            sentAt={row.evaluationEmailSentAt}
            hasEmail={row.hasEmail}
            labels={labels}
            timeZone={timeZone}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * The team's four options (D-155): Incompleta, Prueba, Continúa, No continúa,
 * as far as the domain allows from the current status. "Continúa" records the
 * application and the ELIGIBLE result in one write; "No continúa" first opens
 * the reason dialog. Neither sends anything (D-156).
 */
function EvaluationSelect({
  applicationId,
  code,
  status,
  labels,
  reasons,
  canRecordResult,
}: {
  applicationId: string;
  code: string;
  status: ApplicationStatus;
  labels: ApplicationCardLabels;
  reasons: ReasonOption[];
  canRecordResult: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [declineOpen, setDeclineOpen] = useState(false);
  const allowed = APPLICATION_STATUS_TRANSITIONS[status];
  const next = CARD_APPLICATION_STATUSES.filter(
    (s) => allowed.includes(s) && (canRecordResult || (s !== "ACCEPTED_FOR_SCREENING" && s !== "NOT_PURSUED")),
  );
  if (next.length === 0) {
    return <p className="text-xs text-muted-foreground">{labels.noTransitions}</p>;
  }

  const report = (result: { ok: boolean; error?: string }) => {
    if (result.ok) toast.success(labels.recorded);
    else toast.error((result.error && (labels.statusErrors[result.error] ?? labels.screeningErrors[result.error])) || labels.statusErrors.failed);
  };

  return (
    <>
      <select
        aria-label={labels.statusLabel}
        value={status}
        disabled={pending}
        onChange={(e) => {
          const to = e.target.value;
          if (to === "NOT_PURSUED") {
            setDeclineOpen(true);
            return;
          }
          startTransition(async () => {
            report(
              to === "ACCEPTED_FOR_SCREENING"
                ? await recordEvaluationAction({ applicationId, status: to })
                : await moveApplicationStatus(applicationId, to),
            );
          });
        }}
        className="h-8 w-full rounded-lg border border-input bg-card px-2 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
      >
        <option value={status}>{labels.statusLabels[status]}</option>
        {next.map((s) => (
          <option key={s} value={s}>
            {labels.statusLabels[s]}
          </option>
        ))}
      </select>
      <DeclineDialog
        open={declineOpen}
        onOpenChange={setDeclineOpen}
        applicationId={applicationId}
        code={code}
        reasons={reasons.filter((r) => r.appliesTo.includes("INELIGIBLE"))}
        labels={labels}
        onDone={(result) => {
          report(result);
          if (result.ok) setDeclineOpen(false);
        }}
      />
    </>
  );
}

/** "No continúa": pick the reason; "Otros" asks which (D-155). */
function DeclineDialog({
  open,
  onOpenChange,
  applicationId,
  code,
  reasons,
  labels,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  applicationId: string;
  code: string;
  reasons: ReasonOption[];
  labels: ApplicationCardLabels;
  onDone: (result: { ok: boolean; error?: string }) => void;
}) {
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const chosen = reasons.find((r) => r.id === reasonId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.decline.title.replace("{code}", code)}</DialogTitle>
        </DialogHeader>
        <p className="text-xs leading-relaxed text-muted-foreground">{labels.decline.boundary}</p>
        {reasons.length === 0 ? (
          // A reason is required (D-155), so with none configured nothing can be
          // recorded: say so and give a way out rather than a dead end (D-165).
          <div className="space-y-3">
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">{labels.decline.noReasons}</p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                {labels.decline.cancel}
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!reasonId) return;
              startTransition(async () => {
                onDone(
                  await recordEvaluationAction({
                    applicationId,
                    status: "NOT_PURSUED",
                    reasonId,
                    reasonNote: note,
                  }),
                );
              });
            }}
          >
            <fieldset className="space-y-1.5">
              <legend className="mb-1 text-xs font-medium">{labels.decline.reason}</legend>
              {reasons.map((r) => (
                <label
                  key={r.id}
                  className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60"
                >
                  <input
                    type="radio"
                    name={`reason-${applicationId}`}
                    value={r.id}
                    checked={reasonId === r.id}
                    onChange={() => setReasonId(r.id)}
                    className="mt-0.5"
                  />
                  <span>{r.label}</span>
                </label>
              ))}
            </fieldset>
            {chosen?.requiresNote ? (
              <div className="space-y-1">
                <label htmlFor={`note-${applicationId}`} className="text-xs font-medium">
                  {labels.decline.other}
                </label>
                <Input
                  id={`note-${applicationId}`}
                  value={note}
                  maxLength={280}
                  required
                  onChange={(e) => setNote(e.target.value.replace(/[\r\n]/g, " "))}
                  placeholder={labels.decline.otherPlaceholder}
                />
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                {labels.decline.cancel}
              </Button>
              <Button type="submit" size="sm" disabled={pending || !reasonId}>
                {pending ? labels.submitting : labels.decline.confirm}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The evaluation email (D-156). Nothing is sent until someone opens the
 * preview and presses "Enviar". Once sent, the card says when.
 */
function EvaluationEmailButton({
  applicationId,
  kind,
  preview,
  firstName,
  sentAt,
  hasEmail,
  labels,
  timeZone,
}: {
  applicationId: string;
  kind: "continue" | "decline" | "reminder";
  preview: EvaluationEmailPreview | null;
  firstName: string | null;
  sentAt: Date | null;
  hasEmail: boolean;
  labels: ApplicationCardLabels;
  timeZone: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  if (sentAt) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <MailCheck className="size-3.5" aria-hidden />
        <span data-numeric>{labels.email.sentOn.replace("{date}", formatDate(sentAt, timeZone, true))}</span>
      </p>
    );
  }
  if (!preview) return <p className="text-xs text-muted-foreground">{labels.email.notConfigured}</p>;
  if (!hasEmail) return <p className="text-xs text-muted-foreground">{labels.email.noEmail}</p>;

  const body = firstName ? preview.body.replaceAll("{{nombre}}", firstName) : preview.body;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" className="w-full gap-1.5 rounded-lg" />}>
        <Send className="size-3.5" aria-hidden />
        {kind === "continue"
          ? labels.email.sendContinue
          : kind === "decline"
            ? labels.email.sendDecline
            : labels.email.sendReminder}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{labels.email.previewTitle}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{labels.email.previewHelp}</p>
        {/* Keyed on opening, so each preview starts from the configured text. */}
        {open ? (
          <EditableEmail
            key={applicationId}
            initialSubject={preview.subject}
            initialBody={body}
            pending={pending}
            labels={labels}
            onSend={(edited) =>
              startTransition(async () => {
                const result = await sendEvaluationEmailAction(applicationId, edited);
                if (result.ok) {
                  toast.success(labels.email.sent);
                  setOpen(false);
                } else {
                  toast.error(labels.email.errors[result.error ?? "failed"] ?? labels.email.errors.failed);
                }
              })
            }
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The preview's subject and body, editable in case the message has to go off
 * script (D-163). Unchanged, the configured template is sent as always;
 * changed, the edited wording is sent instead (placeholders such as
 * `{{codigo}}` still filled in), and the record notes that it was edited.
 */
function EditableEmail({
  initialSubject,
  initialBody,
  pending,
  labels,
  onSend,
}: {
  initialSubject: string;
  initialBody: string;
  pending: boolean;
  labels: ApplicationCardLabels;
  onSend: (edited: { subject: string; body: string } | undefined) => void;
}) {
  const [subject, setSubject] = useState(initialSubject);
  const [body, setBody] = useState(initialBody);
  const changed = subject !== initialSubject || body !== initialBody;
  const empty = !subject.trim() || !body.trim();

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="evaluation-subject" className="text-xs font-medium">
          {labels.email.subjectLabel}
        </label>
        <Input
          id="evaluation-subject"
          value={subject}
          maxLength={200}
          onChange={(e) => setSubject(e.target.value.replace(/[\r\n]/g, " "))}
          className="font-semibold"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="evaluation-body" className="text-xs font-medium">
          {labels.email.bodyLabel}
        </label>
        <textarea
          id="evaluation-body"
          value={body}
          maxLength={10000}
          rows={12}
          onChange={(e) => setBody(e.target.value)}
          className="max-h-[45vh] w-full rounded-lg border border-input bg-card px-2.5 py-2 text-sm leading-relaxed outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      {changed ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>{labels.email.editedNote}</span>
          <button
            type="button"
            className="underline underline-offset-4 hover:text-foreground"
            onClick={() => {
              setSubject(initialSubject);
              setBody(initialBody);
            }}
          >
            {labels.email.reset}
          </button>
        </p>
      ) : null}
      <div className="flex justify-end">
        <Button
          size="sm"
          className="gap-1.5"
          disabled={pending || empty}
          onClick={() => onSend(changed ? { subject, body } : undefined)}
        >
          <CheckCircle2 className="size-3.5" aria-hidden />
          {pending ? labels.submitting : labels.email.send}
        </Button>
      </div>
    </div>
  );
}

/** The first word of the name, as `{{nombre}}` reads it, for the preview only. */
function firstNameOf(fullName: string | null): string | null {
  return fullName?.trim().split(/\s+/)[0] || null;
}

function formatDate(value: Date, timeZone: string, withTime: boolean): string {
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "medium",
    ...(withTime ? { timeStyle: "short" } : {}),
    timeZone,
  }).format(value);
}
