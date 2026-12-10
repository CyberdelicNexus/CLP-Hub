import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { summarizeFollowUp } from "@/domain/control-followup";
import { validateReason, type EligibilityReason } from "@/domain/eligibility-reason";
import {
  APPLICATION_STATUS_TRANSITIONS,
  CARD_APPLICATION_STATUSES,
  cohortMemberNumber,
  formatCohortParticipantCode,
  isEvaluationDecisionStatus,
  isValidParticipantCode,
  nextCohortMemberNumber,
} from "@/domain/recruitment";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("evaluation on the application card (D-155)", () => {
  it("offers the team's four options, in their order", () => {
    expect([...CARD_APPLICATION_STATUSES]).toEqual(["INCOMPLETE", "TEST", "ACCEPTED_FOR_SCREENING", "NOT_PURSUED"]);
  });

  it("reaches every option from a new application, and keeps Incompleta and Prueba open", () => {
    for (const s of CARD_APPLICATION_STATUSES) expect(APPLICATION_STATUS_TRANSITIONS.SUBMITTED).toContain(s);
    expect(APPLICATION_STATUS_TRANSITIONS.INCOMPLETE).toContain("ACCEPTED_FOR_SCREENING");
    expect(APPLICATION_STATUS_TRANSITIONS.TEST).toContain("NOT_PURSUED");
    expect(APPLICATION_STATUS_TRANSITIONS.NOT_PURSUED).toEqual([]);
  });

  it("treats only Continúa and No continúa as decisions", () => {
    expect(isEvaluationDecisionStatus("ACCEPTED_FOR_SCREENING")).toBe(true);
    expect(isEvaluationDecisionStatus("NOT_PURSUED")).toBe(true);
    expect(isEvaluationDecisionStatus("INCOMPLETE")).toBe(false);
    expect(isEvaluationDecisionStatus("TEST")).toBe(false);
  });

  const other: EligibilityReason = {
    id: "r",
    code: "OTROS",
    category: "OTHER",
    labelEs: "Otros",
    labelEn: null,
    appliesTo: ["INELIGIBLE"],
    position: 60,
    active: true,
    requiresNote: true,
  };

  it("refuses 'Otros' without saying which", () => {
    expect(validateReason({ status: "INELIGIBLE", reason: other, note: null })).toBe("noteRequired");
    expect(validateReason({ status: "INELIGIBLE", reason: other, note: "Vive fuera" })).toBeNull();
    expect(validateReason({ status: "INELIGIBLE", reason: { ...other, requiresNote: false }, note: null })).toBeNull();
    expect(validateReason({ status: "INELIGIBLE", reason: null, note: null })).toBe("reasonRequired");
  });

  it("records the decision without sending anything: the email is its own button (D-156)", () => {
    const recruitment = read("src/services/recruitment.ts");
    const decision = recruitment.slice(recruitment.indexOf("export async function recordEvaluationDecision"));
    expect(decision.slice(0, decision.indexOf("\n}\n"))).not.toMatch(/deliverAutomaticEmail|sendMail|sendEvaluationEmail/);
  });

  it("reaches deliverAutomaticEmail only from the processor, the cohort plan and the evaluation button", () => {
    const callers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(rel);
        else if (/\.tsx?$/.test(entry.name) && /\bdeliverAutomaticEmail\s*\(/.test(read(rel))) callers.push(rel);
      }
    };
    walk("src");
    expect(callers.sort()).toEqual([
      "src/services/automation.ts",
      "src/services/cohort-plan.ts",
      "src/services/email-delivery.ts",
      "src/services/evaluation-email.ts",
    ]);
  });
});

describe("cohort codes (D-157)", () => {
  it("builds the team's examples", () => {
    expect(formatCohortParticipantCode("P", 1, 1)).toBe("P011");
    expect(formatCohortParticipantCode("P", 3, 1)).toBe("P031");
    expect(formatCohortParticipantCode("C", 2, 1)).toBe("C021");
    expect(formatCohortParticipantCode("P", 1, 10)).toBe("P0110");
  });

  it("reads a code back only for its own arm and cohort", () => {
    expect(cohortMemberNumber("P021", "P", 1)).toBe(2);
    expect(cohortMemberNumber("P021", "C", 1)).toBeNull();
    expect(cohortMemberNumber("P021", "P", 2)).toBeNull();
    expect(cohortMemberNumber("P0110", "P", 10)).toBe(1);
    expect(cohortMemberNumber("P0110", "P", 1)).toBeNull();
    expect(cohortMemberNumber("P-JM1026", "P", 1)).toBeNull();
  });

  it("gives the lowest free number, never reusing one", () => {
    expect(nextCohortMemberNumber([], "P", 1)).toBe(1);
    expect(nextCohortMemberNumber(["P011", "P021", "C011", "P012"], "P", 1)).toBe(3);
    expect(nextCohortMemberNumber(["P011", "P031"], "P", 1)).toBe(2);
  });

  it("accepts the new shape alongside the older ones", () => {
    for (const c of ["P011", "C021", "P0110", "P-000042", "P-JM1026", "P-JM1026-2"]) expect(isValidParticipantCode(c)).toBe(true);
    for (const c of ["P01", "p011", "PP011", "P 011", ""]) expect(isValidParticipantCode(c)).toBe(false);
  });
});

describe("control group follow-up (D-158)", () => {
  it("counts each status", () => {
    expect(
      summarizeFollowUp([
        { status: "RESPONDED", remindersSent: 0 },
        { status: "PENDING", remindersSent: 2 },
        { status: "NO_RESPONSE", remindersSent: 3 },
        { status: "RESPONDED", remindersSent: 1 },
      ]),
    ).toEqual({ RESPONDED: 2, PENDING: 1, NO_RESPONSE: 1 });
  });

  it("sends a cohort's planned emails only once someone activated them", () => {
    const plan = read("src/services/cohort-plan.ts");
    const processor = plan.slice(plan.indexOf("export async function processDuePlannedMessages"));
    expect(processor.slice(0, processor.indexOf("\n}\n"))).toMatch(/isNotNull\(cohorts\.planActivatedAt\)/);
  });
});
