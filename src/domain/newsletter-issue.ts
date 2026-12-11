/**
 * Newsletter issues (D-174): one email to the confirmed list, written in the
 * Hub with the content editor's rich text and sent one recipient at a time.
 *
 * Pure: validation, the `{nombre}` placeholder, the plain-text part and the
 * footer copy. The HTML part is `newsletterIssueHtml` in `emails/html.ts`; the
 * sending is `services/newsletter-issues.ts`.
 */
import { z } from "zod";
import { parseButtonLine } from "./email-buttons";
import type { NewsletterLocale } from "./newsletter";
import { richTextDocSchema, type RichTextDoc, type RichTextInlineNode } from "./rich-text";

export const NEWSLETTER_ISSUE_STATUSES = ["DRAFT", "SENDING", "SENT"] as const;
export type NewsletterIssueStatus = (typeof NEWSLETTER_ISSUE_STATUSES)[number];

export const NEWSLETTER_DELIVERY_STATUSES = ["PENDING", "SENDING", "SENT", "FAILED", "SKIPPED"] as const;
export type NewsletterDeliveryStatus = (typeof NEWSLETTER_DELIVERY_STATUSES)[number];

/** Where a send stands: counts of its recipients by outcome. */
export interface NewsletterSendProgress {
  status: NewsletterIssueStatus;
  total: number;
  sent: number;
  failed: number;
  skipped: number;
  remaining: number;
}

export const NEWSLETTER_SUBJECT_MAX = 200;
export const NEWSLETTER_PREVIEW_MAX = 200;

/** Recipients claimed per batch. Small, so a cut-off request leaves little half-done. */
export const NEWSLETTER_SEND_BATCH = 10;
/** At least this long between two emails: stays under the mail provider's rate limit. */
export const NEWSLETTER_SEND_INTERVAL_MS = 550;
/** How long one send request keeps working before it answers with its progress. */
export const NEWSLETTER_SEND_BUDGET_MS = 25_000;
/** A claim older than this is taken over: the request that made it is gone. */
export const NEWSLETTER_CLAIM_STALE_MS = 2 * 60 * 1000;

/** Written anywhere in the body, replaced by each subscriber's first name. */
export const NEWSLETTER_NAME_PLACEHOLDER = "{nombre}";

export const newsletterIssueInputSchema = z.object({
  subject: z.string().trim().max(NEWSLETTER_SUBJECT_MAX),
  preview: z.string().trim().max(NEWSLETTER_PREVIEW_MAX),
  body: richTextDocSchema,
});
export type NewsletterIssueInput = z.infer<typeof newsletterIssueInputSchema>;

function inlineText(nodes: readonly RichTextInlineNode[] | undefined): string {
  return (nodes ?? []).map((n) => (n.type === "text" ? n.text : "\n")).join("");
}

/** Every block's text, for the "is there anything to send" check. */
export function richDocPlainText(doc: RichTextDoc): string {
  return doc.content
    .map((b) =>
      b.type === "paragraph" || b.type === "heading"
        ? inlineText(b.content)
        : b.content.map((item) => inlineText(item.content[0].content)).join("\n"),
    )
    .join("\n")
    .trim();
}

export type NewsletterIssueProblem = "subject" | "body";

/** What still stops an issue from being sent: a subject and some body text. */
export function issueProblems(issue: { subject: string; body: RichTextDoc }): NewsletterIssueProblem[] {
  const out: NewsletterIssueProblem[] = [];
  if (!issue.subject.trim()) out.push("subject");
  if (!richDocPlainText(issue.body)) out.push("body");
  return out;
}

/**
 * The body with `{nombre}` replaced by the subscriber's first name. Without a
 * name (an older row), the placeholder and one space or comma before it go,
 * so "Hola {nombre}," reads "Hola,".
 */
export function personalizeDoc(doc: RichTextDoc, firstName: string | null): RichTextDoc {
  const name = firstName?.trim() ?? "";
  const swap = (nodes: readonly RichTextInlineNode[] | undefined): RichTextInlineNode[] | undefined => {
    if (!nodes) return undefined;
    const out: RichTextInlineNode[] = [];
    for (const n of nodes) {
      if (n.type !== "text" || !n.text.includes(NEWSLETTER_NAME_PLACEHOLDER)) {
        out.push(n);
        continue;
      }
      const text = name
        ? n.text.split(NEWSLETTER_NAME_PLACEHOLDER).join(name)
        : n.text.replace(/[ ,]?\{nombre\}/g, "");
      if (text) out.push({ ...n, text });
    }
    return out.length > 0 ? out : undefined;
  };
  return {
    type: "doc",
    content: doc.content.map((b) => {
      if (b.type === "paragraph" || b.type === "heading") return { ...b, content: swap(b.content) };
      return {
        ...b,
        content: b.content.map((item) => ({
          ...item,
          content: [{ ...item.content[0], content: swap(item.content[0].content) }] as [typeof item.content[0]],
        })),
      };
    }),
  };
}

/** A link as an email can follow it: a site-relative href gets the site's address. */
export function absoluteHref(href: string, baseUrl: string | null): string {
  if (href.startsWith("/") && !href.startsWith("//")) return baseUrl ? `${baseUrl.replace(/\/$/, "")}${href}` : href;
  return href;
}

/**
 * A paragraph that is nothing but one `[Label](https://…)` line, written as
 * text, is a button (D-171's syntax, D-174). Returns it, or null.
 */
export function paragraphButton(nodes: readonly RichTextInlineNode[] | undefined): { label: string; url: string } | null {
  const text = inlineText(nodes);
  if (!text || text.includes("\n")) return null;
  return parseButtonLine(text);
}

function inlineToText(nodes: readonly RichTextInlineNode[] | undefined, baseUrl: string | null): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "\n";
      const link = n.marks?.find((m) => m.type === "link");
      if (!link || link.type !== "link") return n.text;
      const href = absoluteHref(link.attrs.href, baseUrl);
      return href === n.text ? href : `${n.text} (${href})`;
    })
    .join("");
}

/** The plain-text part: paragraphs, "- " and "1. " lists, links written out. */
export function richDocToText(doc: RichTextDoc, baseUrl: string | null): string {
  return doc.content
    .map((b) => {
      if (b.type === "paragraph") {
        const button = paragraphButton(b.content);
        return button ? `${button.label}: ${button.url}` : inlineToText(b.content, baseUrl);
      }
      if (b.type === "heading") return inlineToText(b.content, baseUrl);
      return b.content
        .map((item, i) => `${b.type === "orderedList" ? `${i + 1}.` : "-"} ${inlineToText(item.content[0].content, baseUrl)}`)
        .join("\n");
    })
    .filter((s) => s.trim())
    .join("\n\n");
}

export interface NewsletterFooterCopy {
  eyebrow: string;
  why: string;
  leave: string;
}

/** The footer every issue carries, in the subscriber's language. */
export const NEWSLETTER_FOOTER: Record<NewsletterLocale, NewsletterFooterCopy> = {
  es: {
    eyebrow: "Boletín",
    why: "Recibes este correo porque te suscribiste al boletín de Numadelic.",
    leave: "Darme de baja",
  },
  en: {
    eyebrow: "Newsletter",
    why: "You are receiving this email because you subscribed to Numadelic's newsletter.",
    leave: "Unsubscribe",
  },
  gl: {
    eyebrow: "Boletín",
    why: "Recibes este correo porque te subscribiches ao boletín de Numadelic.",
    leave: "Darme de baixa",
  },
};

export function newsletterFooterCopy(locale: string): NewsletterFooterCopy {
  return NEWSLETTER_FOOTER[(locale in NEWSLETTER_FOOTER ? locale : "es") as NewsletterLocale];
}

/** The plain-text part of one issue for one subscriber. */
export function newsletterIssueText(params: {
  doc: RichTextDoc;
  locale: string;
  unsubscribeUrl: string;
  baseUrl: string | null;
}): string {
  const f = newsletterFooterCopy(params.locale);
  return `${richDocToText(params.doc, params.baseUrl)}\n\n--\n${f.why}\n${f.leave}: ${params.unsubscribeUrl}\n`;
}
