"use client";

import { useActionState, useEffect } from "react";
import { submitInterestAction, type InterestState } from "@/app/(public)/clearlight/participar/actions";
import { ApplyFrame } from "@/components/landing/apply-frame";
import { useThirdPartyConsent } from "@/components/landing/consent";
import {
  INTEREST_EMAIL_MAX_LENGTH,
  INTEREST_NAME_MAX_LENGTH,
  INTEREST_PHONE_MAX_LENGTH,
  type InterestField,
} from "@/domain/interest";
import type { LandingCopy } from "@/content/landing/clear-light";

/**
 * /participar in two steps (D-086). First the contact details the Hub keeps
 * (first name and surname, email, phone, country of residence, D-153); the server creates the application
 * (with a participant code the visitor is never shown, D-087). Then the
 * Qualtrics questionnaire, which opens on its own (D-166): there is no
 * "done" screen with a button in between, because people took it for the end.
 * Its responses carry no code, so the person is asked to type their details
 * the same way there, and the team matches the two records by name.
 */
export function ApplyFlow({
  url,
  apply: APPLY,
  countries,
}: {
  url: string;
  apply: LandingCopy["APPLY"];
  /** Spain first, then the rest by name in the visitor's language (D-153). */
  countries: readonly { code: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<InterestState, FormData>(submitInterestAction, { status: "idle" });
  const { form } = APPLY;

  if (state.status === "ok") return <QuestionnaireNext url={url} apply={APPLY} />;

  const errors = state.status === "invalid" ? state.errors : {};
  const fieldError = (f: InterestField) => {
    const e = errors[f];
    return e ? form.errors[e] : null;
  };
  const field = (name: InterestField, label: string, type: string, autoComplete: string, maxLength: number) => {
    const err = fieldError(name);
    return (
      <div className="apply__field">
        <label htmlFor={`interest-${name}`}>{label}</label>
        <input
          id={`interest-${name}`}
          name={name}
          type={type}
          autoComplete={autoComplete}
          maxLength={maxLength}
          required
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `interest-${name}-error` : undefined}
        />
        {err ? (
          <p id={`interest-${name}-error`} className="apply__error">
            {err}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <form action={action} className="apply__form" noValidate>
      <h2 className="apply__form-title">{form.title}</h2>
      <p className="apply__form-intro">{form.intro}</p>
      <div className="apply__pair">
        {field("firstName", form.firstName, "text", "given-name", INTEREST_NAME_MAX_LENGTH)}
        {field("lastName", form.lastName, "text", "family-name", INTEREST_NAME_MAX_LENGTH)}
      </div>
      {field("email", form.email, "email", "email", INTEREST_EMAIL_MAX_LENGTH)}
      {field("phone", form.phone, "tel", "tel", INTEREST_PHONE_MAX_LENGTH)}
      <div className="apply__field">
        <label htmlFor="interest-residenceCountry">{form.country}</label>
        <select
          id="interest-residenceCountry"
          name="residenceCountry"
          autoComplete="country"
          required
          defaultValue=""
          aria-invalid={fieldError("residenceCountry") ? true : undefined}
          aria-describedby={fieldError("residenceCountry") ? "interest-residenceCountry-error" : undefined}
        >
          <option value="" disabled>
            {form.countryPlaceholder}
          </option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
        {fieldError("residenceCountry") ? (
          <p id="interest-residenceCountry-error" className="apply__error">
            {fieldError("residenceCountry")}
          </p>
        ) : null}
      </div>
      {/* Honeypot, hidden from people and from assistive tech. */}
      <div className="apply__hp" aria-hidden>
        <label htmlFor="interest-website">Website</label>
        <input id="interest-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="apply__check">
        <input id="interest-privacy" name="privacy" type="checkbox" required />
        <label htmlFor="interest-privacy">
          {form.privacyBefore}{" "}
          <a href="/clearlight/privacidad" className="cl-link" target="_blank" rel="noopener">
            {form.privacyLink}
          </a>
          {form.privacyAfter}
        </label>
      </div>
      {state.status === "invalid" && state.privacy ? <p className="apply__error">{form.errors.privacy}</p> : null}
      {state.status === "closed" ? <p className="apply__error">{form.errors.closed}</p> : null}
      {state.status === "failed" ? <p className="apply__error">{form.errors.failed}</p> : null}
      {/* Said before sending too: when the questionnaire opens in the tab, the
          visitor never sees the page again to read it (D-166). */}
      <p className="apply__ref">{form.matchNote}</p>
      <button type="submit" className="cl-btn apply__submit" disabled={pending}>
        {pending ? form.sending : form.submit}
      </button>
    </form>
  );
}

/**
 * Straight after the details are saved, the questionnaire (D-166). With
 * third-party consent it loads framed on the page (D-085) at once; without
 * it the tab goes to Qualtrics, since visiting the questionnaire is not
 * loading its content into this site (the always-there "new tab" link already
 * worked that way). A plain link covers a navigation that does not happen.
 */
function QuestionnaireNext({ url, apply: APPLY }: { url: string; apply: LandingCopy["APPLY"] }) {
  const consent = useThirdPartyConsent();
  const { form } = APPLY;

  useEffect(() => {
    if (consent === "none" || consent === "rejected") window.location.assign(url);
  }, [consent, url]);

  if (consent === "accepted") {
    return (
      <div className="apply__done">
        <p className="apply__done-text" role="status">
          {form.done}
          <span className="apply__ref">{form.matchNote}</span>
        </p>
        <ApplyFrame url={url} apply={APPLY} autoOpen />
      </div>
    );
  }
  return (
    <div className="apply__done">
      <p className="apply__done-text" role="status">
        {form.opening}
        <span className="apply__ref">
          <a href={url} className="cl-link" rel="external noopener noreferrer">
            {form.openingLink}
          </a>
        </span>
      </p>
    </div>
  );
}
