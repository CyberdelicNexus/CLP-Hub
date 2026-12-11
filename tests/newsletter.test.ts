import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NEWSLETTER_COPY } from "@/content/newsletter";
import { validateTemplateBody } from "@/domain/communication";
import { automaticTemplateProblem } from "@/domain/automation";
import {
  NEWSLETTER_LOCALES,
  confirmUrl,
  isNewsletterToken,
  newsletterConfirmEmail,
  newsletterCsv,
  newsletterEmailKey,
  newsletterSource,
  normalizeNewsletterName,
  unsubscribeUrl,
  validateNewsletterEmail,
  validateNewsletterSignup,
} from "@/domain/newsletter";
import { evaluationTemplateFor } from "@/domain/recruitment";
import { newsletterConfirmHtml } from "@/emails/html";
import {
  EVALUATION_DECLINE_BODY,
  EVALUATION_REMINDER,
} from "../scripts/session-materials/messages";

/** D-167: the Numadelic newsletter list. */
describe("newsletter sign-up rules", () => {
  it("validates the address", () => {
    expect(validateNewsletterEmail("")).toBe("required");
    expect(validateNewsletterEmail("not-an-email")).toBe("invalidEmail");
    expect(validateNewsletterEmail(`${"a".repeat(195)}@x.com`)).toBe("tooLong");
    expect(validateNewsletterEmail("ana@example.org")).toBeNull();
  });

  it("requires a name and surname with letters in them (D-169)", () => {
    expect(validateNewsletterSignup({ firstName: "", lastName: "123", email: "ana@example.org" })).toEqual({
      firstName: "required",
      lastName: "invalidName",
    });
    expect(validateNewsletterSignup({ firstName: "Ana", lastName: "López García", email: "ana@example.org" })).toEqual({});
    expect(validateNewsletterSignup({ firstName: "a".repeat(121), lastName: "B", email: "x" })).toEqual({
      firstName: "tooLong",
      email: "invalidEmail",
    });
    expect(normalizeNewsletterName("  María   José ")).toBe("María José");
  });

  it("keys one row per address, whatever its casing", () => {
    expect(newsletterEmailKey("  Ana@Example.ORG ")).toBe("ana@example.org");
  });

  it("takes the source from a fixed list, never free text from the URL", () => {
    expect(newsletterSource("rechazo")).toBe("EVALUATION_DECLINE");
    expect(newsletterSource("RECHAZO")).toBe("EVALUATION_DECLINE");
    expect(newsletterSource("<script>")).toBe("WEB");
    expect(newsletterSource(null)).toBe("WEB");
  });

  it("accepts only well-formed tokens", () => {
    expect(isNewsletterToken("a".repeat(43))).toBe(true);
    expect(isNewsletterToken("a".repeat(42))).toBe(false);
    expect(isNewsletterToken("a".repeat(42) + "/")).toBe(false);
    expect(isNewsletterToken(undefined)).toBe(false);
  });

  it("builds the links under the domain's root", () => {
    expect(confirmUrl("https://numadelic.org/", "T")).toBe("https://numadelic.org/newsletter/confirmar?t=T");
    expect(unsubscribeUrl("https://numadelic.org", "T")).toBe("https://numadelic.org/newsletter/baja?t=T");
  });
});

describe("newsletter export", () => {
  it("quotes cells, defuses formulas and carries each unsubscribe link", () => {
    const csv = newsletterCsv(
      [
        {
          firstName: "Ana",
          lastName: "López",
          email: "ana@example.org",
          locale: "es",
          confirmedAt: new Date("2026-12-11T10:00:00Z"),
          token: "tok",
        },
        { firstName: "+Eve", lastName: "X", email: '=HYPERLINK("x")@evil.com', locale: "en", confirmedAt: null, token: "t2" },
      ],
      "https://numadelic.org",
    );
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe('"nombre","apellidos","email","idioma","confirmado","enlace_baja"');
    expect(lines[1]).toBe(
      '"Ana","López","ana@example.org","es","2026-12-11T10:00:00.000Z","https://numadelic.org/newsletter/baja?t=tok"',
    );
    expect(lines[2].startsWith(`"'+Eve","X","'=HYPERLINK(""x"")@evil.com"`)).toBe(true);
  });
});

describe("newsletter copy and email", () => {
  it("has every string in every language", () => {
    const shape = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? shape(v).map((s) => `${k}.${s}`) : [k]));
    const es = shape(NEWSLETTER_COPY.es).sort();
    for (const locale of NEWSLETTER_LOCALES) {
      expect(shape(NEWSLETTER_COPY[locale]).sort()).toEqual(es);
      for (const value of Object.values(NEWSLETTER_COPY[locale].errors)) expect(value.length).toBeGreaterThan(0);
    }
  });

  it("sends the link in both parts, under Numadelic's name, escaped", () => {
    const url = "https://numadelic.org/newsletter/confirmar?t=abc&x=<b>";
    const text = newsletterConfirmEmail({ locale: "es", firstName: "Ana", url });
    expect(text.subject).toMatch(/Numadelic/);
    expect(text.text.startsWith("Hola, Ana:")).toBe(true);
    expect(text.text).toContain(url);
    const html = newsletterConfirmHtml({ locale: "gl", firstName: "<i>Ana</i>", url, logoSrc: "data:," });
    expect(html).toContain("Ola, &lt;i&gt;Ana&lt;/i&gt;:");
    expect(html).toContain('lang="gl"');
    expect(html).toContain(">Numadelic</p>");
    expect(html).not.toContain("<b>");
  });

  it("collects nothing but the name, surname, address and consent on the public form", () => {
    const form = readFileSync(join(process.cwd(), "src/app/(public)/newsletter/newsletter-forms.tsx"), "utf8");
    const names = [
      ...[...form.matchAll(/name="([a-z]+)"/g)].map((m) => m[1]),
      ...[...form.matchAll(/field\("([a-zA-Z]+)"/g)].map((m) => m[1]),
    ].sort();
    expect(names).toEqual(["consent", "email", "firstName", "lastName", "origen", "t", "website"]);
  });
});

/** The evaluation emails (D-156, D-167, D-168). */
describe("evaluation emails", () => {
  it("maps each status to its configured email", () => {
    const ids = { continueId: "c", declineId: "d", reminderId: "r" };
    expect(evaluationTemplateFor("ACCEPTED_FOR_SCREENING", ids)).toBe("c");
    expect(evaluationTemplateFor("NOT_PURSUED", ids)).toBe("d");
    expect(evaluationTemplateFor("INCOMPLETE", ids)).toBe("r");
    expect(evaluationTemplateFor("INCOMPLETE", { ...ids, reminderId: null })).toBeNull();
    expect(evaluationTemplateFor("SUBMITTED", ids)).toBeUndefined();
  });

  it("puts the Instagram and newsletter buttons in the 'No continúa' email (D-171)", () => {
    expect(EVALUATION_DECLINE_BODY).toContain("@numadelic");
    expect(EVALUATION_DECLINE_BODY).toContain("[Síguenos en Instagram](https://www.instagram.com/numadelic)");
    expect(EVALUATION_DECLINE_BODY).toContain("[Apúntate al boletín](https://numadelic.org/newsletter?origen=rechazo)");
    // Joana's support lines are still there, before the new ones.
    expect(EVALUATION_DECLINE_BODY.indexOf("024")).toBeLessThan(EVALUATION_DECLINE_BODY.indexOf("@numadelic"));
  });

  it("sends the reminder with the study's questionnaire link, through the automatic path", () => {
    const url = "https://example.qualtrics.com/jfe/form/SV_TEST";
    const body = EVALUATION_REMINDER.body(url);
    expect(body).toContain(url);
    expect(validateTemplateBody(body, "PARTICIPANT")).toBeNull();
    expect(automaticTemplateProblem({ channel: "EMAIL", audience: "PARTICIPANT", bodyEs: body })).toBeNull();
    expect(automaticTemplateProblem({ channel: "EMAIL", audience: "PARTICIPANT", bodyEs: EVALUATION_DECLINE_BODY })).toBeNull();
  });
});
