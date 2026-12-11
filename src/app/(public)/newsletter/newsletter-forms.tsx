"use client";

import { useActionState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { NEWSLETTER_EMAIL_MAX_LENGTH, NEWSLETTER_NAME_MAX_LENGTH, type NewsletterField } from "@/domain/newsletter";
import type { NewsletterCopy } from "@/content/newsletter";
import "@/components/landing/newsletter.css";
import { confirmAction, subscribeAction, unsubscribeAction, type SubscribeState, type TokenState } from "./actions";

/**
 * The sign-up form (D-167, D-169), drawn as one slim strip (D-173): name,
 * surname and email side by side inside a gradient border, the button at the
 * end, the consent tick on its own line beneath. On a phone the strip folds
 * into two rows. Labels stay in the markup for screen readers; the
 * placeholders carry them visually.
 */
export function SubscribeForm({ copy, origin }: { copy: NewsletterCopy; origin: string | null }) {
  const [state, action, pending] = useActionState<SubscribeState, FormData>(subscribeAction, { status: "idle" });

  if (state.status === "ok") {
    return (
      <div className="nl-done" role="status">
        <span className="nl-done__mark" aria-hidden>
          <Check />
        </span>
        <p>{copy.done}</p>
      </div>
    );
  }

  const errors = state.status === "invalid" ? state.errors : {};
  const values = state.status === "idle" ? null : state.values;
  const messages: { id: string; text: string }[] = [];
  const field = (
    name: NewsletterField,
    label: string,
    type: string,
    autoComplete: string,
    maxLength: number,
  ) => {
    const code = errors[name];
    const err = code ? copy.errors[code] : null;
    if (err) messages.push({ id: `newsletter-${name}-error`, text: `${label}: ${err}` });
    return (
      <div className={`nl-field nl-field--${name}`} data-invalid={err ? "" : undefined}>
        <label htmlFor={`newsletter-${name}`} className="nl-sr">
          {label}
        </label>
        <input
          id={`newsletter-${name}`}
          name={name}
          type={type}
          autoComplete={autoComplete}
          maxLength={maxLength}
          placeholder={label}
          defaultValue={values?.[name] ?? ""}
          required
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `newsletter-${name}-error` : undefined}
        />
      </div>
    );
  };
  const fields = (
    <>
      {field("firstName", copy.firstName, "text", "given-name", NEWSLETTER_NAME_MAX_LENGTH)}
      {field("lastName", copy.lastName, "text", "family-name", NEWSLETTER_NAME_MAX_LENGTH)}
      {field("email", copy.email, "email", "email", NEWSLETTER_EMAIL_MAX_LENGTH)}
    </>
  );
  if (state.status === "invalid" && state.consent) messages.push({ id: "newsletter-consent-error", text: copy.errors.consent });
  if (state.status === "unavailable") messages.push({ id: "newsletter-error", text: copy.errors.unavailable });
  if (state.status === "failed") messages.push({ id: "newsletter-error", text: copy.errors.failed });

  return (
    <form action={action} className="nl-form" noValidate>
      {origin ? <input type="hidden" name="origen" value={origin} /> : null}
      <div className="nl-strip">
        {fields}
        <button type="submit" className="nl-submit" disabled={pending}>
          <span>{pending ? copy.sending : copy.submit}</span>
          <ArrowRight aria-hidden />
        </button>
      </div>
      {/* Honeypot, hidden from people and from assistive tech. */}
      <div className="apply__hp" aria-hidden>
        <label htmlFor="newsletter-website">Website</label>
        <input id="newsletter-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="nl-consent">
        <input
          id="newsletter-consent"
          name="consent"
          type="checkbox"
          required
          defaultChecked={values !== null && !(state.status === "invalid" && state.consent)}
          aria-invalid={state.status === "invalid" && state.consent ? true : undefined}
        />
        <label htmlFor="newsletter-consent">
          {copy.consentBefore}{" "}
          <a href="/clearlight/privacidad" className="cl-link" target="_blank" rel="noopener">
            {copy.consentLink}
          </a>
          {copy.consentAfter}
        </label>
      </div>
      {messages.length > 0 ? (
        <ul className="nl-errors" role="alert">
          {messages.map((m) => (
            <li key={m.id} id={m.id}>
              {m.text}
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

/**
 * The button behind a confirmation or unsubscribe link. The link itself only
 * shows this page: mail scanners open links, and must not confirm or
 * unsubscribe anyone by doing so.
 */
export function TokenForm({
  token,
  kind,
  copy,
}: {
  token: string;
  kind: "confirm" | "leave";
  copy: NewsletterCopy;
}) {
  const [state, action, pending] = useActionState<TokenState, FormData>(
    kind === "confirm" ? confirmAction : unsubscribeAction,
    { status: "idle" },
  );
  const c = kind === "confirm" ? copy.confirm : copy.leave;

  const message =
    state.status === "confirmed"
      ? copy.confirm.done
      : state.status === "already"
        ? copy.confirm.already
        : state.status === "left"
          ? copy.leave.done
          : state.status === "invalid"
            ? c.invalid
            : null;
  if (message) {
    return (
      <div className="newsletter__result" role="status">
        <p className="apply__done-text">{message}</p>
        {kind === "confirm" && state.status !== "invalid" ? <p className="apply__ref">{copy.confirm.leaveNote}</p> : null}
      </div>
    );
  }

  return (
    <form action={action} className="apply__form">
      <input type="hidden" name="t" value={token} />
      <p className="apply__form-intro">{c.body}</p>
      {state.status === "failed" ? <p className="apply__error">{copy.errors.generic}</p> : null}
      <button type="submit" className="cl-btn apply__submit" disabled={pending}>
        {pending ? copy.sending : c.button}
      </button>
    </form>
  );
}
