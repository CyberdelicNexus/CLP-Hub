"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createArmAction,
  setArmCodePrefixAction,
  setArmMessagePlanAction,
  setEvaluationTemplatesAction,
  type SettingsState,
} from "./actions";
import type { SettingsLabels } from "./settings-forms";

/** A "use server" module may only export functions, so initial state lives here. */
const initial: SettingsState = { error: null };

function ErrorLine({ state, errors }: { state: SettingsState; errors: Record<string, string> }) {
  if (!state.error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {errors[state.error] ?? state.error}
    </p>
  );
}

/**
 * Add a study arm (D-116) — "Grupo control", "Grupo del programa". Creating one
 * allocates nobody; allocations are still recorded from the approved mechanism.
 */
export function CreateArmForm({
  labels,
}: {
  labels: SettingsLabels & {
    code: string;
    name: string;
    physicalConsent: string;
    help: string;
  };
}) {
  const [state, action, pending] = useActionState(createArmAction, initial);
  return (
    <form key={state.ok ? "done" : "new"} action={action} className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="armCode">{labels.code}</Label>
        <Input id="armCode" name="code" required maxLength={24} placeholder="CONTROL" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="armName">{labels.name}</Label>
        <Input id="armName" name="nameEs" required maxLength={80} placeholder="Grupo control" />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="requiresPhysicalConsent" className="size-4 rounded border-input" />
        {labels.physicalConsent}
      </label>
      <p className="text-xs text-muted-foreground sm:col-span-2">{labels.help}</p>
      <div className="sm:col-span-2">
        <ErrorLine state={state} errors={labels.errors} />
        <Button type="submit" size="sm" className="mt-2 rounded-lg" disabled={pending}>
          {pending ? labels.submitting : labels.submit}
        </Button>
      </div>
    </form>
  );
}

/** The letter this arm's cohort codes start with (D-157): P011, C011. */
export function ArmCodePrefixForm({
  armId,
  prefix,
  labels,
}: {
  armId: string;
  prefix: string | null;
  labels: SettingsLabels & { prefix: string; saved: string };
}) {
  const [state, action, pending] = useActionState(setArmCodePrefixAction, initial);
  return (
    <form action={action} className="flex items-center gap-1.5">
      <input type="hidden" name="armId" value={armId} />
      <Label htmlFor={`prefix-${armId}`} className="text-xs text-muted-foreground">
        {labels.prefix}
      </Label>
      <Input
        // Remounts when the saved letter changes: Base UI warns if an
        // uncontrolled field's default changes under it.
        key={prefix ?? ""}
        id={`prefix-${armId}`}
        name="prefix"
        defaultValue={prefix ?? ""}
        maxLength={1}
        className="h-7 w-12 text-center font-mono text-xs uppercase"
      />
      <Button type="submit" size="xs" variant="outline" disabled={pending}>
        {labels.submit}
      </Button>
      {state.ok ? <span className="text-xs text-muted-foreground">{labels.saved}</span> : null}
      <ErrorLine state={state} errors={labels.errors} />
    </form>
  );
}

/**
 * "Plan de mensajes" (D-161): this arm's cohorts have no sessions of their
 * own and show the dated message plan. Saves as soon as it is ticked.
 */
export function ArmMessagePlanForm({
  armId,
  enabled,
  labels,
}: {
  armId: string;
  enabled: boolean;
  labels: SettingsLabels & { messagePlan: string };
}) {
  const [state, action, pending] = useActionState(setArmMessagePlanAction, initial);
  return (
    <form action={action} className="flex items-center gap-1.5">
      <input type="hidden" name="armId" value={armId} />
      <input type="hidden" name="enabled" value={enabled ? "off" : "on"} />
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={enabled}
          disabled={pending}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className="size-4 rounded border-input"
        />
        {labels.messagePlan}
      </label>
      <ErrorLine state={state} errors={labels.errors} />
    </form>
  );
}

/** Which email each evaluation outcome sends, when someone presses the button (D-156). */
export function EvaluationTemplatesForm({
  continueTemplateId,
  declineTemplateId,
  reminderTemplateId,
  options,
  labels,
}: {
  continueTemplateId: string | null;
  declineTemplateId: string | null;
  reminderTemplateId: string | null;
  options: { id: string; label: string }[];
  labels: SettingsLabels & {
    continueLabel: string;
    declineLabel: string;
    reminderLabel: string;
    none: string;
    help: string;
    saved: string;
  };
}) {
  const [state, action, pending] = useActionState(setEvaluationTemplatesAction, initial);
  const select = "h-9 w-full rounded-lg border border-input bg-card px-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5">
        <Label htmlFor="continueTemplateId">{labels.continueLabel}</Label>
        <select id="continueTemplateId" name="continueTemplateId" defaultValue={continueTemplateId ?? ""} className={select}>
          <option value="">{labels.none}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="declineTemplateId">{labels.declineLabel}</Label>
        <select id="declineTemplateId" name="declineTemplateId" defaultValue={declineTemplateId ?? ""} className={select}>
          <option value="">{labels.none}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="reminderTemplateId">{labels.reminderLabel}</Label>
        <select id="reminderTemplateId" name="reminderTemplateId" defaultValue={reminderTemplateId ?? ""} className={select}>
          <option value="">{labels.none}</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-3">{labels.help}</p>
      <div className="flex items-center gap-2 sm:col-span-3">
        <Button type="submit" size="sm" className="rounded-lg" disabled={pending}>
          {pending ? labels.submitting : labels.submit}
        </Button>
        {state.ok ? <span className="text-sm text-muted-foreground">{labels.saved}</span> : null}
      </div>
      <ErrorLine state={state} errors={labels.errors} />
    </form>
  );
}
