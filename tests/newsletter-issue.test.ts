import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  NEWSLETTER_FOOTER,
  issueProblems,
  newsletterIssueInputSchema,
  newsletterIssueText,
  personalizeDoc,
  richDocToText,
} from "@/domain/newsletter-issue";
import type { RichTextDoc } from "@/domain/rich-text";
import { newsletterIssueHtml, richDocHtml } from "@/emails/html";

const BASE = "https://numadelic.org";

const doc: RichTextDoc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Novedades <de> diciembre" }] },
    { type: "paragraph", content: [{ type: "text", text: "Hola {nombre}, ¿qué tal?" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Lee " },
        { type: "text", text: "el artículo", marks: [{ type: "link", attrs: { href: "/clearlight" } }, { type: "bold" }] },
        { type: "text", text: " en violeta", marks: [{ type: "textColor", attrs: { token: "chart-1" } }] },
      ],
    },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Uno" }] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Dos" }] }] },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "[Apúntate](https://numadelic.org/newsletter)" }] },
  ],
};

describe("newsletter issues (D-174)", () => {
  it("needs a subject and some body text before it can be sent", () => {
    expect(issueProblems({ subject: "", body: { type: "doc", content: [{ type: "paragraph" }] } })).toEqual([
      "subject",
      "body",
    ]);
    expect(issueProblems({ subject: "Hola", body: doc })).toEqual([]);
  });

  it("validates the body with the content editor's schema", () => {
    expect(newsletterIssueInputSchema.safeParse({ subject: " A ", preview: "", body: doc }).success).toBe(true);
    const bad = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }],
    };
    expect(newsletterIssueInputSchema.safeParse({ subject: "A", preview: "", body: bad }).success).toBe(false);
    const html = { type: "doc", content: [{ type: "html", content: "<script>" }] };
    expect(newsletterIssueInputSchema.safeParse({ subject: "A", preview: "", body: html }).success).toBe(false);
  });

  it("fills {nombre} with each first name, and drops it cleanly when there is none", () => {
    const named = richDocToText(personalizeDoc(doc, "Lucía"), BASE);
    expect(named).toContain("Hola Lucía, ¿qué tal?");
    const nameless = richDocToText(personalizeDoc(doc, null), BASE);
    expect(nameless).toContain("Hola, ¿qué tal?");
    expect(nameless).not.toContain("{nombre}");
  });

  it("writes a plain-text part with lists, full links and buttons", () => {
    const text = richDocToText(doc, BASE);
    expect(text).toContain("el artículo (https://numadelic.org/clearlight)");
    expect(text).toContain("- Uno\n- Dos");
    expect(text).toContain("Apúntate: https://numadelic.org/newsletter");
  });

  it("draws email-safe HTML: escaped, inline colours, absolute links, a button", () => {
    const html = richDocHtml(doc, BASE);
    expect(html).toContain("Novedades &lt;de&gt; diciembre");
    expect(html).not.toContain("<de>");
    expect(html).toContain('href="https://numadelic.org/clearlight"');
    expect(html).toContain("color:#8179df");
    expect(html).not.toMatch(/class=/);
    expect(html).toContain('<ul style="');
    // The button paragraph is a table cell button, not the literal syntax.
    expect(html).toContain('href="https://numadelic.org/newsletter"');
    expect(html).not.toContain("[Apúntate]");
  });

  it("gives every email its own unsubscribe link and the footer in the subscriber's language", () => {
    const url = `${BASE}/newsletter/baja?t=abc`;
    for (const locale of ["es", "en", "gl"] as const) {
      const html = newsletterIssueHtml({ subject: "S", preview: "P", doc, locale, unsubscribeUrl: url, baseUrl: BASE });
      expect(html).toContain(`href="${url}"`);
      expect(html).toContain(NEWSLETTER_FOOTER[locale].leave);
      expect(html).toContain(`lang="${locale}"`);
      const text = newsletterIssueText({ doc, locale, unsubscribeUrl: url, baseUrl: BASE });
      expect(text).toContain(`${NEWSLETTER_FOOTER[locale].leave}: ${url}`);
    }
  });

  it("sends one email per person with a List-Unsubscribe header and an idempotency key", () => {
    const src = readFileSync(join(process.cwd(), "src/services/newsletter-issues.ts"), "utf8");
    expect(src).toContain('"List-Unsubscribe"');
    expect(src).toContain("idempotencyKey: `newsletter-${d.id}`");
    expect(src).toContain("to: [d.email]");
    expect(src).toContain('skipLocked: true');
  });
});
