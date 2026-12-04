/**
 * One-off: the headsets travel by courier (2026-12-04, D-154). Run once, after
 * migration 0035, through the same services the Hub uses, so every change
 * carries its usual audit row attributed to --actor.
 *
 *   npx tsx --conditions=react-server scripts/seed-shipping.ts --actor=<staff email> [--dry-run]
 *
 * Before: S0 was a home visit where the team handed the headset over and the
 * paper consent was signed; POST was a home visit to fill in the last
 * questionnaire and collect the headset. Now the headset is posted with a return
 * label and the paper consent in the box; S0 is a one-to-one video call with the
 * preparation session in VR; at the end the participant sends it back.
 *
 * What it does, each step skipped when already done:
 *
 * 1. S0 stays INDIVIDUAL, DELIVERY, with the physical consent and the initial
 *    session checks, but is held in VR (with the video call), not in person.
 *    Its stage follows.
 * 2. POST stays INDIVIDUAL, PICKUP, with the questionnaire check, but is no
 *    longer in person: ASYNCHRONOUS, renamed after what happens. Its stage follows.
 * 3. Messages 07 to 10, 22 and 23 (WhatsApp, copied by hand) say the headset
 *    is posted, and at the end collected by the courier on a prepaid label with
 *    the signed paper consent in the box, instead of brought and collected by
 *    the team. Message 23 no longer mentions physiological measures: there are
 *    none any more (founder, 2026-12-04).
 *
 * Not done here: the published session pages (/estudio) that describe the home
 * visit (s0-preparacion, s6-preparacion, s6-integracion). They are versioned
 * content with their own approval, revised in the Hub's content editor.
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

function arg(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
}

const MESSAGES: Record<string, { nameEs?: string; bodyEs: string }> = {
  "m07-asignacion-programa": {
    bodyEs: `¡Hola, {{nombre}}! Gracias por firmar el consentimiento. Te escribimos para contarte que, por sorteo, formas parte del *grupo que hará el programa Clear Light*.

El programa tiene 7 encuentros:
• Sesión 0: te enviamos a casa por mensajería las gafas de realidad virtual y hacemos juntos, por videollamada, la sesión de preparación.
• Sesiones 1 y 6: encuentros en grupo por Zoom.
• Sesiones 2 a 5: sesiones en grupo con las gafas, desde tu casa.

Aquí tienes el calendario: {{instrucciones}}
En unos días te escribiremos para confirmar la dirección de envío y la fecha de la sesión 0.

Cualquier duda, escríbenos por aquí.
El equipo de Clear Light`,
  },
  "m08-s0-una-semana-antes": {
    nameEs: "08 · S0: una semana antes (envío y fecha de la videollamada)",
    bodyEs: `¡Hola, {{nombre}}! Esta semana te enviamos por mensajería las gafas de realidad virtual. ¿Nos confirmas la dirección a la que te las mandamos?

En el paquete encontrarás:
• Las gafas, ya preparadas, y sus mandos.
• El consentimiento informado en papel: fírmalo y guárdalo en la caja, nos lo devolverás con las gafas al final del programa.
• Una etiqueta de devolución, ya pagada: guárdala también para el final.

Cuando lleguen, haremos juntos la sesión 0 por videollamada: te ayudamos a ponerlas en marcha y hacemos la sesión de preparación. Durará como máximo una hora y media. ¿Te viene bien alguno de estos días? {{instrucciones}}

Si puede estar contigo la persona que te acompañe, mejor.
El equipo de Clear Light`,
  },
  "m09-s0-un-dia-antes": {
    bodyEs: `¡Hola, {{nombre}}! Te recordamos que mañana, {{fecha}} a las {{hora}}, hacemos la sesión 0 por videollamada. Te acompañará {{responsable}}.

Para ese día, solo necesitas:
• Las gafas cargadas y su caja a mano.
• Un asiento cómodo con espacio para mover los brazos.
• Tus gafas graduadas, si las usas.
• Un rato tranquilo, sin interrupciones.

Si el paquete todavía no te ha llegado, avísanos por aquí.
Aquí tienes una guía breve de la sesión: https://numadelic.org/clearlight/estudio/sesiones/s0/preparacion
¡Hasta mañana!

El equipo de Clear Light`,
  },
  "m10-s0-despues": {
    nameEs: "10 · S0: después de la sesión",
    bodyEs: `Gracias por la sesión de hoy, {{nombre}}. Ya tienes las gafas listas en casa.

Próximos pasos:
• Únete al grupo de WhatsApp del programa: {{enlace}}
• La sesión 1 será por Zoom el {{fecha}} a las {{hora}}; te mandaremos el enlace el día antes.
• Guarda las gafas en su caja y cárgalas la noche antes de cada sesión.
• Guarda también el consentimiento firmado y la etiqueta de devolución: irán de vuelta con las gafas al terminar el programa.

Aquí tienes una página con todo esto y una práctica breve: https://numadelic.org/clearlight/estudio/sesiones/s0/integracion
Cualquier duda, escríbenos.

El equipo de Clear Light`,
  },
  "m22-s6-despues": {
    bodyEs: `Gracias a todo el grupo por recorrer este camino juntos. Os dejamos las prácticas, preguntas y recursos para los próximos días: https://numadelic.org/clearlight/estudio/sesiones/s6/integracion

En unos días os escribiremos por privado para el último cuestionario y para explicaros cómo devolver las gafas. Si os apetece, compartid una frase de cierre en el grupo.

El equipo de Clear Light`,
  },
  "m23-visita-post": {
    nameEs: "23 · POST: una semana después de S6 (cuestionario y devolución)",
    bodyEs: `¡Hola, {{nombre}}! Para terminar el programa, te pedimos dos cosas:

1. Responder el último cuestionario: {{enlace}}
2. Preparar las gafas para la devolución: guárdalas en su caja con los mandos y el consentimiento firmado, y pega en el paquete la etiqueta de devolución que venía con ellas. La mensajería pasará a recogerlo por tu casa el {{fecha}}, sin coste para ti.

Si tienes cualquier problema con el envío, escríbenos por aquí.

Gracias por todo lo que has compartido en este camino.
El equipo de Clear Light`,
  },
};

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const actorEmail = arg("actor");
  if (!actorEmail) throw new Error("Pass --actor=<email of the staff member this is recorded as>.");

  const { eq } = await import("drizzle-orm");
  const { getDb } = await import("@/db/client");
  const schema = await import("@/db/schema");
  const { validateTemplateBody } = await import("@/domain/communication");
  const sessions = await import("@/services/sessions");
  const stages = await import("@/services/program-stages");
  const comms = await import("@/services/communications");

  const db = getDb();
  const [study] = await db
    .select({ id: schema.studies.id })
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

  const templates = await db
    .select()
    .from(schema.sessionTemplates)
    .where(eq(schema.sessionTemplates.studyId, study.id));
  const byCode = new Map(templates.map((t) => [t.code, t]));
  const programStages = await db
    .select()
    .from(schema.programStages)
    .where(eq(schema.programStages.studyId, study.id));

  // 1–2 · S0 and POST keep their headset role and checks; only how they are held changes.
  const plan = [
    { code: "s0", modality: "VR" as const, nameEs: undefined, handoff: "DELIVERY" },
    { code: "post", modality: "ASYNCHRONOUS" as const, nameEs: "POST · Cuestionario final y devolución", handoff: "PICKUP" },
  ];
  for (const step of plan) {
    const tpl = byCode.get(step.code);
    if (!tpl) throw new Error(`No ${step.code} session in CLP.`);
    if (tpl.attendance !== "INDIVIDUAL" || tpl.deviceHandoff !== step.handoff) {
      throw new Error(`${step.code} is not the individual ${step.handoff} session this script expects; check Configuración.`);
    }
    const rename = step.nameEs && tpl.nameEs !== step.nameEs;
    if (tpl.modality !== step.modality || rename) {
      console.log(`${step.code.padEnd(8)}→ ${step.modality}${rename ? `, «${step.nameEs}»` : ""}`);
      if (!dryRun) {
        await sessions.updateSessionTemplate({
          ...base,
          templateId: tpl.id,
          modality: step.modality,
          ...(rename ? { nameEs: step.nameEs } : {}),
        });
      }
    } else console.log(`${step.code.padEnd(8)}unchanged`);

    const stage = programStages.find((st) => st.id === tpl.stageId);
    if (stage && stage.modality !== step.modality) {
      console.log(`stage   ${stage.code} → ${step.modality}`);
      if (!dryRun) await stages.updateProgramStage({ ...base, stageId: stage.id, modality: step.modality });
    }
  }

  // 3 · The messages.
  const messages = await db
    .select()
    .from(schema.communicationTemplates)
    .where(eq(schema.communicationTemplates.studyId, study.id));
  const byKey = new Map(messages.map((m) => [m.key, m]));
  for (const [key, next] of Object.entries(MESSAGES)) {
    const current = byKey.get(key);
    if (!current) {
      console.log(`${key}: not found, skipped`);
      continue;
    }
    const problem = validateTemplateBody(next.bodyEs, current.audience);
    if (problem) throw new Error(`${key}: ${problem}`);
    const nameEs = next.nameEs ?? current.nameEs;
    if (current.bodyEs === next.bodyEs && current.nameEs === nameEs) {
      console.log(`${key}: unchanged`);
      continue;
    }
    console.log(`${key}: rewritten for shipping${current.bodyEn ? " (English text left as it was)" : ""}`);
    if (!dryRun) {
      await comms.updateTemplate({
        ...base,
        templateId: current.id,
        nameEs,
        bodyEs: next.bodyEs,
        bodyEn: current.bodyEn,
        sessionTemplateId: current.sessionTemplateId,
      });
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
