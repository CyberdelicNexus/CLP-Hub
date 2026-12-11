/**
 * The Hub's emails in the Clear Light site's style (D-119), as HTML strings.
 *
 * Why strings and not React Email components: rendering React to HTML needs
 * `react-dom/server`, which Next.js refuses inside the server code that sends
 * these emails (server actions, the webhook, the processor) — "react-dom/server
 * is not supported in React Server Components". Plain functions work in all of
 * them, in scripts and in tests, with nothing to bundle.
 *
 * Email-safe by construction, following the email-best-practices skill: one
 * centred 560px table, inline styles only, no flexbox, grid or media queries,
 * a hidden preview line, `lang`, a single heading, presentation tables, and
 * text contrast above 4.5:1 on the dark surface. Every value from outside
 * (a reply, a question, a template body) goes through `esc`, so nothing a
 * person typed can become markup.
 *
 * Pure: no environment, no I/O. `render.ts` supplies URLs and the logo.
 */

import type { InquiryLocale } from "@/domain/inquiry-mail";
import { parseButtonLine } from "@/domain/email-buttons";
import { newsletterConfirmCopy, type NewsletterLocale } from "@/domain/newsletter";
import { absoluteHref, newsletterFooterCopy, paragraphButton } from "@/domain/newsletter-issue";
import { isSafeHref } from "@/domain/markdown";
import type { RichTextDoc, RichTextInlineNode, TextColorToken } from "@/domain/rich-text";

/** The landing page's tokens (`src/components/landing/landing.css`). */
export const EMAIL = {
  canvas: "#000000",
  surface: "#000000",
  surfaceSoft: "#151a2b",
  line: "#262c3a",
  ink: "#f2f5ef",
  inkSoft: "#c3cbc6",
  muted: "#8f9ba4",
  accent: "#b79cff",
  accentStrong: "#d3c2ff",
  accentInk: "#170c30",
  gradient: "linear-gradient(90deg,#cdb9ff 0%,#a888f6 48%,#dba8ee 100%)",
  font: "Manrope,'Segoe UI',Helvetica,Arial,sans-serif",
} as const;

export const LOGO_CID = "clear-light-logo";

/**
 * The logo's orb drawn as a CSS radial gradient (D-164), stops sampled from
 * public/brand/logo.png. Some phone mail apps run a dark-mode filter over
 * images (lightness flipped, hue kept), which turned the black logo into a
 * white square even though the email is already dark; backgrounds are left
 * alone. Nothing is fetched, so D-119 still holds: no request reports an open.
 */
export const LOGO_ORB_GRADIENT =
  "radial-gradient(circle closest-side at 50% 50%,#f4ebec 0%,#eadde2 8%,#d9c7d6 12%,#c3adc8 16%,#a58db9 20%,#8d74ae 25%,#725ba1 30%,#604a94 35%,#523d85 40%,#443377 45%,#3b2c6a 50%,#31235c 55%,#2c1f52 60%,#1c1437 70%,#120d23 80%,#0a0814 90%,#05040a 100%)";

/**
 * The 44px logo square. Everywhere but Outlook on Windows it is a cell with
 * the gradient over black; Outlook cannot draw CSS gradients, so it gets the
 * inline image instead, through its conditional comment. Elsewhere the same
 * image is referenced but hidden, so it is not listed as an attachment.
 */
function logoMark(logoSrc: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td role="img" aria-label="Clear Light" width="44" height="44" style="width:44px;height:44px;font-size:0;line-height:0;background-color:#010101;background-image:${LOGO_ORB_GRADIENT};"><!--[if mso]><img src="${esc(logoSrc)}" width="44" height="44" alt="Clear Light" style="display:block;border:0;"><![endif]--><!--[if !mso]><!--><img src="${esc(logoSrc)}" width="1" height="1" alt="" style="display:none;width:0;height:0;max-height:0;overflow:hidden;border:0;"><!--<![endif]--></td></tr></table>`;
}

export function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const URL_PATTERN = /(https:\/\/[^\s<>"')]+)/g;

/** Escaped text with https links made clickable. */
function linkify(line: string): string {
  return line
    .split(URL_PATTERN)
    .map((part, i) =>
      i % 2 === 1
        ? `<a href="${esc(part)}" style="color:${EMAIL.accentStrong};text-decoration:underline;word-break:break-all;">${esc(part)}</a>`
        : esc(part),
    )
    .join("");
}

/** Blank-line paragraphs, line breaks kept, links clickable. */
export function richText(text: string, color: string = EMAIL.inkSoft): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;color:${color};font-size:15px;line-height:24px;">${p
          .split("\n")
          .map(linkify)
          .join("<br>")}</p>`,
    )
    .join("");
}

/**
 * A template body (D-171): like `richText`, except that a paragraph made only
 * of `[Label](https://…)` lines is drawn as buttons, one under the other.
 */
export function templateText(text: string, color: string = EMAIL.inkSoft): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((p) => {
      const lines = p.split("\n");
      const buttons = lines.map(parseButtonLine);
      if (buttons.every((b) => b !== null)) {
        return `<div style="margin:0 0 16px;">${buttons.map((b) => button(b!.url, b!.label)).join("")}</div>`;
      }
      return `<p style="margin:0 0 16px;color:${color};font-size:15px;line-height:24px;">${lines
        .map((line, i) => {
          const b = buttons[i];
          // A button line inside running text reads as a plain link.
          return b ? link(b.url, b.label) : linkify(line);
        })
        .join("<br>")}</p>`;
    })
    .join("");
}

function footerLine(html: string): string {
  return `<p style="margin:0 0 6px;color:${EMAIL.muted};font-size:12px;line-height:18px;">${html}</p>`;
}

function link(href: string, label: string): string {
  return `<a href="${esc(href)}" style="color:${EMAIL.accentStrong};text-decoration:underline;">${esc(label)}</a>`;
}

function heading(text: string, size = 24): string {
  return `<h1 style="margin:0 0 14px;color:${EMAIL.ink};font-size:${size}px;line-height:${size + 6}px;font-weight:600;letter-spacing:-0.02em;font-family:${EMAIL.font};">${esc(text)}</h1>`;
}

function button(href: string, label: string): string {
  // A table cell button: holds its padding and colour in Outlook too.
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;"><tr><td style="border-radius:999px;background-color:${EMAIL.accent};"><a href="${esc(href)}" style="display:inline-block;padding:12px 24px;border-radius:999px;color:${EMAIL.accentInk};font-size:14px;font-weight:600;text-decoration:none;font-family:${EMAIL.font};">${esc(label)}</a></td></tr></table>`;
}

/**
 * The shared frame: the gradient line, the logo and name, the content, a
 * quieter footer. `logoSrc` is `cid:…` when sent (the logo travels inline, so
 * it shows where remote images are blocked) or a data URI for a preview.
 */
export function layout(params: {
  lang: string;
  title: string;
  preview: string;
  eyebrow: string;
  content: string;
  footer: string;
  logoSrc?: string;
  /** The name beside the logo: the study's, or Numadelic's for the newsletter (D-167). */
  brand?: string;
}): string {
  const logoSrc = params.logoSrc ?? `cid:${LOGO_CID}`;
  // Pads the preview so the inbox does not pull body text in after it.
  const previewPad = "&#847;&zwnj;&nbsp;".repeat(40);
  return `<!DOCTYPE html>
<html lang="${esc(params.lang)}" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>${esc(params.title)}</title>
</head>
<body style="margin:0;padding:0;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(params.preview)}${previewPad}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:${EMAIL.surface};border:1px solid ${EMAIL.line};border-radius:16px;font-family:${EMAIL.font};">
<tr><td style="height:3px;line-height:3px;font-size:0;background-color:${EMAIL.accent};background-image:${EMAIL.gradient};border-radius:16px 16px 0 0;">&nbsp;</td></tr>
<tr><td style="padding:28px 32px 8px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="width:56px;vertical-align:middle;">${logoMark(logoSrc)}</td>
<td style="vertical-align:middle;">
<p style="margin:0;color:${EMAIL.ink};font-size:17px;line-height:22px;font-weight:600;letter-spacing:-0.01em;">${esc(params.brand ?? "Clear Light")}</p>
<p style="margin:2px 0 0;color:${EMAIL.accentStrong};font-size:11px;line-height:14px;letter-spacing:0.12em;text-transform:uppercase;">${esc(params.eyebrow)}</p>
</td></tr></table>
</td></tr>
<tr><td style="padding:16px 32px 20px;">${params.content}</td></tr>
<tr><td style="padding:18px 32px 22px;border-top:1px solid ${EMAIL.line};border-radius:0 0 16px 16px;">${params.footer}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// The three emails
// ---------------------------------------------------------------------------

/**
 * To the staff who answer inquiries and the team mailbox. It still says nothing
 * about WHAT was asked or by whom (D-088): the question is read in the Hub.
 */
export function staffNoticeHtml(params: { count: number; inboxUrl: string | null; logoSrc?: string }): string {
  const { count, inboxUrl } = params;
  const title = count === 1 ? "Ha llegado una consulta nueva" : `Hay ${count} consultas sin responder`;
  const lead =
    count === 1
      ? "Alguien ha escrito al estudio, desde la web o por email a info@."
      : "Hay varias personas esperando respuesta, desde la web o por email a info@.";
  return layout({
    lang: "es",
    title,
    preview: `${title}. Léela y respóndela en el Hub.`,
    eyebrow: "Hub del equipo",
    logoSrc: params.logoSrc,
    content:
      heading(title) +
      richText(`${lead} Léela y respóndela en Consultas: tu respuesta le llega por email.`) +
      (inboxUrl ? button(inboxUrl, "Abrir Consultas") : ""),
    footer:
      footerLine("Este aviso no incluye la pregunta a propósito: puede contener datos personales, y se lee solo en el Hub.") +
      footerLine("Lo recibes porque respondes consultas del estudio o es el buzón del equipo."),
  });
}

/**
 * To the same people, for a new application (D-152). It names nobody: the
 * applicant's details are read in the Hub.
 */
export function applicationNoticeHtml(params: { count: number; listUrl: string | null; logoSrc?: string }): string {
  const { count, listUrl } = params;
  const title = "Ha llegado una solicitud nueva";
  const lead =
    count <= 1
      ? "Alguien ha solicitado participar en el estudio desde la web."
      : `Alguien ha solicitado participar en el estudio desde la web. Hay ${count} solicitudes pendientes de revisar.`;
  return layout({
    lang: "es",
    title,
    preview: `${title}. Revísala en el Hub.`,
    eyebrow: "Hub del equipo",
    logoSrc: params.logoSrc,
    content: heading(title) + richText(`${lead} Revísala en Solicitudes.`) + (listUrl ? button(listUrl, "Abrir Solicitudes") : ""),
    footer:
      footerLine("Este aviso no incluye los datos de la persona a propósito: se consultan solo en el Hub.") +
      footerLine("Lo recibes porque respondes consultas del estudio o es el buzón del equipo."),
  });
}

const REPLY_COPY: Record<InquiryLocale, { title: string; eyebrow: string; yourQuestion: string; footer: string; site: string }> = {
  es: {
    title: "Respuesta a tu consulta",
    eyebrow: "Estudio de investigación",
    yourQuestion: "Tu consulta",
    footer: "Puedes responder a este correo si tienes más dudas.",
    site: "Más información sobre el estudio",
  },
  en: {
    title: "Reply to your question",
    eyebrow: "Research study",
    yourQuestion: "Your question",
    footer: "You can reply to this email if you have more questions.",
    site: "More about the study",
  },
  gl: {
    title: "Resposta á túa consulta",
    eyebrow: "Estudo de investigación",
    yourQuestion: "A túa consulta",
    footer: "Podes responder a este correo se tes máis dúbidas.",
    site: "Máis información sobre o estudo",
  },
};

/** To the person who asked. Their question is quoted, since the Hub keeps no copy. */
export function inquiryReplyHtml(params: {
  locale: InquiryLocale;
  reply: string;
  question: string;
  siteUrl: string | null;
  logoSrc?: string;
}): string {
  const c = REPLY_COPY[params.locale];
  const quote = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 0;"><tr><td style="padding:14px 16px 2px;background-color:${EMAIL.surfaceSoft};border-left:3px solid ${EMAIL.accent};border-radius:8px;">
<p style="margin:0 0 8px;color:${EMAIL.accentStrong};font-size:11px;line-height:14px;letter-spacing:0.12em;text-transform:uppercase;">${esc(c.yourQuestion)}</p>
${richText(params.question, EMAIL.muted)}
</td></tr></table>`;
  return layout({
    lang: params.locale,
    title: c.title,
    preview: params.reply.replace(/\s+/g, " ").slice(0, 110),
    eyebrow: c.eyebrow,
    logoSrc: params.logoSrc,
    content: heading(c.title, 22) + richText(params.reply, EMAIL.ink) + quote,
    footer: footerLine(esc(c.footer)) + (params.siteUrl ? footerLine(link(params.siteUrl, c.site)) : ""),
  });
}

/**
 * An automatic email to a participant (D-116): the study's own template,
 * rendered, in the study's frame. Spanish, like every participant message.
 */
export function participantMessageHtml(params: {
  subject: string;
  body: string;
  siteUrl: string | null;
  logoSrc?: string;
}): string {
  return layout({
    lang: "es",
    title: params.subject,
    preview: params.body.replace(/\s+/g, " ").slice(0, 110),
    eyebrow: "Estudio de investigación",
    logoSrc: params.logoSrc,
    content: heading(params.subject, 22) + templateText(params.body),
    footer:
      footerLine("Recibes este mensaje porque participas en el estudio Clear Light.") +
      footerLine("Si tienes dudas, responde a este correo y te contestará el equipo.") +
      (params.siteUrl ? footerLine(link(params.siteUrl, "Información del estudio")) : ""),
  });
}

/**
 * The newsletter's double opt-in email (D-167), in the visitor's language and
 * under Numadelic's name. The link is the only way onto the list.
 */
export function newsletterConfirmHtml(params: {
  locale: NewsletterLocale;
  firstName: string;
  url: string;
  logoSrc?: string;
}): string {
  const c = newsletterConfirmCopy(params.locale);
  return layout({
    lang: params.locale,
    title: c.subject,
    preview: c.intro,
    eyebrow: c.eyebrow,
    brand: "Numadelic",
    logoSrc: params.logoSrc,
    content:
      heading(c.title, 22) +
      richText(c.greeting(params.firstName)) +
      richText(c.intro) +
      button(params.url, c.button) +
      richText(params.url, EMAIL.muted),
    footer: footerLine(esc(c.ignore)) + footerLine(esc(c.signoff)),
  });
}

// ---------------------------------------------------------------------------
// Newsletter issues (D-174)
// ---------------------------------------------------------------------------

/** The editor's five text colours (`--chart-*` in globals.css), as hex for mail clients. */
const EMAIL_TEXT_COLOR: Record<TextColorToken, string> = {
  "chart-1": "#8179df",
  "chart-2": "#24a5da",
  "chart-3": "#3fbd9c",
  "chart-4": "#ee955c",
  "chart-5": "#e26278",
};

const HEADING_STYLE: Record<1 | 2 | 3 | 4, { size: number; line: number }> = {
  1: { size: 26, line: 32 },
  2: { size: 21, line: 28 },
  3: { size: 18, line: 25 },
  4: { size: 16, line: 22 },
};

function inlineHtml(nodes: readonly RichTextInlineNode[] | undefined, baseUrl: string | null): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "hardBreak") return "<br>";
      let out = esc(n.text);
      let href: string | null = null;
      for (const m of n.marks ?? []) {
        if (m.type === "bold") out = `<strong style="font-weight:600;color:${EMAIL.ink};">${out}</strong>`;
        else if (m.type === "italic") out = `<em>${out}</em>`;
        else if (m.type === "underline") out = `<u>${out}</u>`;
        else if (m.type === "code")
          out = `<code style="font-family:Consolas,'Courier New',monospace;font-size:0.92em;background-color:${EMAIL.surfaceSoft};border-radius:4px;padding:1px 5px;">${out}</code>`;
        else if (m.type === "textColor") out = `<span style="color:${EMAIL_TEXT_COLOR[m.attrs.token]};">${out}</span>`;
        else if (m.type === "link" && isSafeHref(m.attrs.href)) href = absoluteHref(m.attrs.href, baseUrl);
      }
      return href
        ? `<a href="${esc(href)}" style="color:${EMAIL.accentStrong};text-decoration:underline;">${out}</a>`
        : out;
    })
    .join("");
}

/**
 * The content editor's rich text (domain/rich-text.ts) as email HTML: inline
 * styles only, every text escaped, only safe links. A paragraph that is just
 * `[Label](https://…)` becomes a button, as in templates (D-171).
 */
export function richDocHtml(doc: RichTextDoc, baseUrl: string | null): string {
  const p = `margin:0 0 16px;color:${EMAIL.inkSoft};font-size:15px;line-height:24px;`;
  return doc.content
    .map((b) => {
      if (b.type === "paragraph") {
        const btn = paragraphButton(b.content);
        if (btn) return `<div style="margin:0 0 16px;">${button(btn.url, btn.label)}</div>`;
        const inner = inlineHtml(b.content, baseUrl);
        return inner ? `<p style="${p}">${inner}</p>` : `<p style="${p}">&nbsp;</p>`;
      }
      if (b.type === "heading") {
        const h = HEADING_STYLE[b.attrs.level];
        const tag = `h${Math.min(b.attrs.level + 1, 4)}`;
        return `<${tag} style="margin:8px 0 12px;color:${EMAIL.ink};font-size:${h.size}px;line-height:${h.line}px;font-weight:600;letter-spacing:-0.015em;font-family:${EMAIL.font};">${inlineHtml(b.content, baseUrl)}</${tag}>`;
      }
      const tag = b.type === "orderedList" ? "ol" : "ul";
      const items = b.content
        .map((item) => `<li style="margin:0 0 6px;">${inlineHtml(item.content[0].content, baseUrl)}</li>`)
        .join("");
      return `<${tag} style="margin:0 0 16px;padding-left:22px;color:${EMAIL.inkSoft};font-size:15px;line-height:24px;">${items}</${tag}>`;
    })
    .join("");
}

/**
 * One newsletter issue for one subscriber (D-174), under Numadelic's name.
 * The footer says why it arrived and carries the person's own unsubscribe link.
 */
export function newsletterIssueHtml(params: {
  subject: string;
  preview: string;
  doc: RichTextDoc;
  locale: string;
  unsubscribeUrl: string;
  baseUrl: string | null;
  logoSrc?: string;
}): string {
  const f = newsletterFooterCopy(params.locale);
  return layout({
    lang: params.locale,
    title: params.subject,
    preview: params.preview,
    eyebrow: f.eyebrow,
    brand: "Numadelic",
    logoSrc: params.logoSrc,
    content: richDocHtml(params.doc, params.baseUrl),
    footer:
      footerLine(esc(f.why)) +
      footerLine(link(params.unsubscribeUrl, f.leave) + (params.baseUrl ? ` · ${link(params.baseUrl, "numadelic.org")}` : "")),
  });
}
