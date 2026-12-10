import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEAM_NAV } from "@/domain/navigation";

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8");

describe("archiving a participant (D-162)", () => {
  const ops = read("src", "services", "participant-ops.ts");
  const service = ops.slice(ops.indexOf("export async function setParticipantArchived"));
  const archiveBody = service.slice(0, service.indexOf("\n}\n"));

  it("deletes nothing: it sets a flag, takes them out of the cohort and cancels what was planned", () => {
    expect(archiveBody).not.toMatch(/\.delete\(/);
    expect(archiveBody).toContain("removedAt: now");
    expect(archiveBody).toContain("cancelOpenActionsForParticipant(tx");
    expect(archiveBody).toContain('"participant.archived"');
    expect(archiveBody).toContain('"participant.unarchived"');
  });

  it("is audited in the same transaction", () => {
    expect(archiveBody).toContain("getDb().transaction(async (tx)");
    expect(archiveBody).toMatch(/recordAuditEvent\(tx,/);
  });

  it("leaves archived people out of the list unless asked for", () => {
    expect(ops).toContain("options.archived ? isNotNull(participants.archivedAt) : isNull(participants.archivedAt)");
  });

  it("never writes to an archived person automatically", () => {
    const automation = read("src", "services", "automation.ts");
    expect(automation).toContain("!participant?.archivedAt");
    expect(automation).toMatch(/isNull\(participants\.archivedAt\)/);
  });

  it("needs participants.manage", () => {
    const actions = read("src", "app", "(team)", "hub", "(app)", "participantes", "actions.ts");
    const action = actions.slice(actions.indexOf("export async function setArchivedAction"));
    expect(action).toContain('assertPermission(ctx, "participants.manage")');
  });
});

describe("the Evaluación entry (D-160)", () => {
  it("is not in the team menu", () => {
    expect(TEAM_NAV.find((s) => s.path === "evaluacion")).toBeUndefined();
  });
});

describe("editing the evaluation email before sending (D-163)", () => {
  const delivery = read("src", "services", "email-delivery.ts");
  const evaluation = read("src", "services", "evaluation-email.ts");

  it("only a person's send can carry edited wording", () => {
    expect(delivery).toContain("const override = sentBy ? params.override : undefined;");
  });

  it("checks the edited body's placeholders like a template's", () => {
    expect(delivery).toContain("automaticTemplateProblem({ ...template, bodyEs: body })");
    expect(delivery).toContain("renderTemplate(body, values");
  });

  it("still stores the template, never the edited text (D-039), and audits the edit", () => {
    expect(delivery).toContain("templateBody: template.bodyEs");
    expect(delivery).toContain("editedBeforeSend: true");
  });

  it("refuses an empty or oversized edit", () => {
    expect(evaluation).toContain('throw new EvaluationEmailRefused("editInvalid")');
  });
});

describe("the test-environment allowlist (D-163)", () => {
  it("is reported as its own reason, not as a provider rejection", () => {
    const mailer = read("src", "services", "mailer.ts");
    const block = mailer.slice(mailer.indexOf('event: "mail.not_allowed"'));
    expect(block.slice(0, 200)).toContain('reason: "not_allowed"');
  });
});
