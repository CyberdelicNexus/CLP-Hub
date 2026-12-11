"use client";

import { useActionState } from "react";
import { NEWSLETTER_EMAIL_MAX_LENGTH } from "@/domain/newsletter";
import type { NewsletterCopy } from "@/content/newsletter";
import { confirmAction, subscribeAction, unsubscribeAction, type SubscribeState, type TokenState } from "./actions";

/** The sign-up form (D-167): an email and the consent tick, nothing else. */
export function SubscribeForm({ copy, origin }: { copy: NewsletterCopy; origin: string | null }) {
  const [state, action, pending] = useActionState<SubscribeState, FormData>(subscribeAction, { status: "idle" });

  if (state.status === "ok") {
    return (
      <p className="apply__done-text newsletter__done" role="status">
        {copy.done}
      </p>
    );
  }

  const emailError = state.status === "invalid" && state.email ? copy.errors[state.email] : null;
  return (
    <form action={action} className="apply__form" noValidate>
      {origin ? <input type="hidden" name="origen" value={origin} /> : null}
      <div className="apply__field">
        <label htmlFor="newsletter-email">{copy.email}</label>
        <input
          id="newsletter-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={NEWSLETTER_EMAIL_MAX_LENGTH}
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? "newsletter-email-error" : undefined}
        />
        {emailError ? (
          <p id="newsletter-email-error" className="apply__error">
            {emailError}
          </p>
        ) : null}
      </div>
      {/* Honeypot, hidden from people and from assistive tech. */}
      <div className="apply__hp" aria-hidden>
        <label htmlFor="newsletter-website">Website</label>
        <input id="newsletter-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="apply__check">
        <input id="newsletter-consent" name="consent" type="checkbox" required />
        <label htmlFor="newsletter-consent">
          {copy.consentBefore}{" "}
          <a href="/clearlight/privacidad" className="cl-link" target="_blank" rel="noopener">
            {copy.consentLink}
          </a>
          {copy.consentAfter}
        </label>
      </div>
      {state.status === "invalid" && state.consent ? <p className="apply__error">{copy.errors.consent}</p> : null}
      {state.status === "unavailable" ? <p className="apply__error">{copy.errors.unavailable}</p> : null}
      {state.status === "failed" ? <p className="apply__error">{copy.errors.failed}</p> : null}
      <button type="submit" className="cl-btn apply__submit" disabled={pending}>
        {pending ? copy.sending : copy.submit}
      </button>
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
