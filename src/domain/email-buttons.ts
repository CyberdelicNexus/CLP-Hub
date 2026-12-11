/**
 * Buttons in a template email (D-171). A line of a template body that is only
 * `[Label](https://…)` is drawn as a button in the HTML part and written as
 * "Label: https://…" in the plain-text part. Anything else stays text, and a
 * bare https link is still made clickable.
 *
 * The syntax is the template's own (configuration, editable in Comunicaciones
 * and in the card's preview), not something the Hub adds: the founder asked
 * for the "No continúa" email's Instagram and newsletter links as buttons.
 */

const BUTTON_LINE = /^\s*\[([^\]\n]{1,80})\]\((https:\/\/[^\s()<>"]+)\)\s*$/;

export interface EmailButton {
  label: string;
  url: string;
}

/** The button a line describes, or null when the line is ordinary text. */
export function parseButtonLine(line: string): EmailButton | null {
  const m = BUTTON_LINE.exec(line);
  if (!m) return null;
  const label = m[1].trim();
  return label ? { label, url: m[2] } : null;
}

/** The plain-text part: each button line becomes "Label: url". */
export function buttonsToPlainText(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const b = parseButtonLine(line);
      return b ? `${b.label}: ${b.url}` : line;
    })
    .join("\n");
}
