/**
 * One-off: the team's evaluation on the application card (2026-12, D-155 to
 * D-158). Run once, after migration 0036, through the Hub's own services, so
 * every change carries its usual audit row attributed to --actor.
 *
 *   npx tsx --conditions=react-server scripts/seed-evaluation.ts --actor=<staff email> [--dry-run] [--reasons-only]
 *
 * What it does, each step skipped when already done:
 *
 * 1. Joana's wording for the evaluation emails, m01 ("Continúa"), m02
 *    ("No continúa", with the founder's Instagram and newsletter lines, D-167)
 *    and m28 ("Incompleta": answer the questionnaire, D-168, with the study's
 *    own screening_url as its link), all chosen in Configuración → Correos de
 *    la evaluación. Nothing is sent: the card's "Enviar correo" button does that,
 *    one person at a time, when someone presses it.
 * 2. Joana's six "No continúa" reasons, with "Otros" asking which. Any other
 *    reason that applied to "No elegible" is retired (kept for the records
 *    already using it, no longer offered). Listed in the dry run.
 * 3. Two WhatsApp reminders for the control group's questionnaires
 *    (m26, m27), drafts for the team to review.
 *
 * `--reasons-only` does step 2 alone (2026-12-11: CLP had no reasons, so
 * "No continúa" could not be recorded, while the wording waits for review).
 *
 * Not done here: the arms' code letters (P, C) and each cohort's number. Set
 * them in Configuración → Grupos and in each cohort's "Editar".
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

/** Joana's list, in her order (D-155). The category is the CONSORT grouping. */
const REASONS = [
  { code: "NO_RESIDE_ESPANA", category: "LOGISTICS", labelEs: "No reside en España", requiresNote: false },
  { code: "SIN_ENFERMEDAD_AMENAZANTE", category: "DID_NOT_MEET_CRITERIA", labelEs: "No tiene una enfermedad potencialmente mortal", requiresNote: false },
  { code: "SALUD_MENTAL_GRAVE", category: "DID_NOT_MEET_CRITERIA", labelEs: "Problemas de salud mental graves", requiresNote: false },
  { code: "DETERIORO_FISICO", category: "DID_NOT_MEET_CRITERIA", labelEs: "Deterioro físico que impide la participación en el estudio", requiresNote: false },
  { code: "PERCEPCION_AMENAZA_MENOR_5", category: "DID_NOT_MEET_CRITERIA", labelEs: "Percepción de amenaza menor que 5", requiresNote: false },
  { code: "OTROS", category: "OTHER", labelEs: "Otros", requiresNote: true },
] as const;

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const reasonsOnly = process.argv.includes("--reasons-only");
  const actorEmail = arg("actor");
  if (!actorEmail) throw new Error("Pass --actor=<email of the staff member this is recorded as>.");

  const { eq } = await import("drizzle-orm");
  const { getDb } = await import("@/db/client");
  const schema = await import("@/db/schema");
  const { validateTemplateBody } = await import("@/domain/communication");
  const comms = await import("@/services/communications");
  const ops = await import("@/services/participant-ops");
  const evaluation = await import("@/services/evaluation-email");
  const { MESSAGE_TEMPLATES, CONTROL_REMINDERS, EVALUATION_REMINDER } = await import("./session-materials/messages");

  const db = getDb();
  const [study] = await db
    .select({ id: schema.studies.id, screeningUrl: schema.studies.screeningUrl })
    .from(schema.studies)
    .where(eq(schema.studies.code, "CLP"))
    .limit(1);
  if (!study) throw new Error("CLP study not found.");
  const [actor] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, actorEmail))
    .limit(1);
  if (!actor) throw new Error(`No staff user with email ${actorEmail}.`);
  const base = { studyId: study.id, actorId: actor.id };

  // 1 · The evaluation emails.
  const loadTemplates = async () => {
    const rows = await db
      .select()
      .from(schema.communicationTemplates)
      .where(eq(schema.communicationTemplates.studyId, study.id));
    return new Map(rows.map((m) => [m.key, m]));
  };
  let byKey = await loadTemplates();
  if (!reasonsOnly && !study.screeningUrl) {
    throw new Error("CLP has no screening URL (Configuración): the questionnaire reminder needs it as its link.");
  }
  const evaluationTemplates = [
    ...MESSAGE_TEMPLATES.filter((m) => m.key === "m01-evaluacion-positiva" || m.key === "m02-evaluacion-negativa"),
    {
      key: EVALUATION_REMINDER.key,
      stage: "INFO_REQUEST" as const,
      nameEs: EVALUATION_REMINDER.nameEs,
      bodyEs: EVALUATION_REMINDER.body(study.screeningUrl ?? ""),
    },
  ];
  if (!reasonsOnly) for (const next of evaluationTemplates) {
    const key = next.key;
    const current = byKey.get(key);
    const problem = validateTemplateBody(next.bodyEs, "PARTICIPANT");
    if (problem) throw new Error(`${key}: ${problem}`);
    if (!current) {
      console.log(`${key}: created`);
      if (!dryRun) {
        await comms.createTemplate({ ...base, key, stage: next.stage, channel: "EMAIL", nameEs: next.nameEs, bodyEs: next.bodyEs });
      }
    } else if (current.bodyEs !== next.bodyEs.trim() || current.nameEs !== next.nameEs) {
      console.log(`${key}: Joana's wording`);
      if (!dryRun) {
        await comms.updateTemplate({
          ...base,
          templateId: current.id,
          nameEs: next.nameEs,
          bodyEs: next.bodyEs,
          bodyEn: current.bodyEn,
          sessionTemplateId: current.sessionTemplateId,
        });
      }
    } else console.log(`${key}: unchanged`);
  }
  if (!dryRun && !reasonsOnly) {
    byKey = await loadTemplates();
    await evaluation.setEvaluationTemplates({
      ...base,
      continueTemplateId: byKey.get("m01-evaluacion-positiva")?.id ?? null,
      declineTemplateId: byKey.get("m02-evaluacion-negativa")?.id ?? null,
      reminderTemplateId: byKey.get(EVALUATION_REMINDER.key)?.id ?? null,
    });
  }
  if (!reasonsOnly) console.log("evaluation emails: m01 for Continúa, m02 for No continúa, m28 for Incompleta");

  // 2 · The reasons.
  const keep = new Set<string>(REASONS.map((r) => r.code));
  for (const [i, r] of REASONS.entries()) {
    const outcome = dryRun
      ? "would be set"
      : await ops.configureEligibilityReason({
          ...base,
          code: r.code,
          category: r.category,
          labelEs: r.labelEs,
          appliesTo: ["INELIGIBLE"],
          position: (i + 1) * 10,
          active: true,
          requiresNote: r.requiresNote,
        });
    console.log(`reason  ${r.code.padEnd(28)}${outcome}`);
  }
  const existing = await ops.listEligibilityReasons(study.id);
  for (const r of existing) {
    if (keep.has(r.code) || !r.active || !r.appliesTo.includes("INELIGIBLE")) continue;
    console.log(`reason  ${r.code.padEnd(28)}retired («${r.labelEs}»)`);
    if (!dryRun) {
      await ops.configureEligibilityReason({
        ...base,
        code: r.code,
        category: r.category,
        labelEs: r.labelEs,
        appliesTo: [...r.appliesTo],
        position: r.position,
        active: false,
        requiresNote: Boolean(r.requiresNote),
      });
    }
  }

  // 3 · The control group's reminders.
  for (const m of reasonsOnly ? [] : CONTROL_REMINDERS) {
    if (byKey.has(m.key)) {
      console.log(`${m.key}: already there`);
      continue;
    }
    console.log(`${m.key}: created`);
    if (!dryRun) {
      await comms.createTemplate({ ...base, key: m.key, stage: "FOLLOW_UP", channel: "WHATSAPP", nameEs: m.nameEs, bodyEs: m.bodyEs });
    }
  }

  console.log(dryRun ? "\nDry run: nothing written." : "\nDone.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
