import type { NewsletterLocale } from "@/domain/newsletter";

/**
 * The Numadelic newsletter's public pages (D-167): sign up, confirm, leave.
 * Spanish first; English and Galician like the rest of the public site.
 * `consentBefore` + link + `consentAfter` is the consent the person ticks:
 * change its meaning and bump NEWSLETTER_CONSENT_VERSION.
 */
export interface NewsletterCopy {
  meta: { title: string; description: string };
  back: string;
  eyebrow: string;
  title: string;
  intro: string;
  firstName: string;
  lastName: string;
  email: string;
  consentBefore: string;
  consentLink: string;
  consentAfter: string;
  submit: string;
  sending: string;
  done: string;
  instagram: string;
  errors: {
    required: string;
    tooLong: string;
    invalidEmail: string;
    invalidName: string;
    consent: string;
    unavailable: string;
    failed: string;
    /** A confirmation or unsubscribe button that did not go through. */
    generic: string;
  };
  confirm: {
    title: string;
    body: string;
    button: string;
    done: string;
    already: string;
    invalid: string;
    leaveNote: string;
  };
  leave: {
    title: string;
    body: string;
    button: string;
    done: string;
    invalid: string;
  };
}

export const NEWSLETTER_COPY: Record<NewsletterLocale, NewsletterCopy> = {
  es: {
    meta: {
      title: "Boletín de Numadelic",
      description: "Recibe por correo las novedades de Numadelic: nuestros estudios, publicaciones y experiencias.",
    },
    back: "Volver a numadelic.org",
    eyebrow: "Boletín",
    title: "Recibe las novedades de Numadelic",
    intro:
      "Te escribiremos de vez en cuando para contarte en qué estamos trabajando: los avances de nuestros estudios, publicaciones y nuevas experiencias. Puedes darte de baja cuando quieras.",
    firstName: "Nombre",
    lastName: "Apellidos",
    email: "Correo electrónico",
    consentBefore: "Quiero recibir el boletín de Numadelic por correo electrónico. He leído la",
    consentLink: "política de privacidad",
    consentAfter: ".",
    submit: "Suscribirme",
    sending: "Enviando…",
    done: "Revisa tu correo: te hemos enviado un enlace para confirmar la suscripción. Si no lo ves en unos minutos, mira en la carpeta de spam.",
    instagram: "También puedes seguirnos en Instagram:",
    errors: {
      required: "Este dato es necesario.",
      tooLong: "El texto es demasiado largo.",
      invalidEmail: "Revisa el correo electrónico.",
      invalidName: "Revisa este dato.",
      consent: "Para suscribirte, marca la casilla.",
      unavailable: "Ahora mismo no podemos recibir más suscripciones. Inténtalo de nuevo en un rato.",
      failed: "No hemos podido enviarte el correo de confirmación. Inténtalo de nuevo más tarde.",
      generic: "Algo ha fallado. Inténtalo de nuevo más tarde.",
    },
    confirm: {
      title: "Confirma tu suscripción",
      body: "Pulsa el botón para empezar a recibir el boletín de Numadelic.",
      button: "Confirmar suscripción",
      done: "¡Listo! Ya recibirás el boletín de Numadelic.",
      already: "Esta suscripción ya estaba confirmada.",
      invalid: "Este enlace no es válido o ha caducado. Puedes volver a suscribirte desde el formulario.",
      leaveNote: "Cada boletín trae un enlace para darte de baja cuando quieras.",
    },
    leave: {
      title: "Darte de baja del boletín",
      body: "Pulsa el botón y borraremos tu dirección de nuestra lista.",
      button: "Darme de baja",
      done: "Hecho. Hemos borrado tu dirección y no recibirás más boletines.",
      invalid: "Este enlace no es válido.",
    },
  },
  en: {
    meta: {
      title: "Numadelic newsletter",
      description: "Get Numadelic's news by email: our studies, publications and experiences.",
    },
    back: "Back to numadelic.org",
    eyebrow: "Newsletter",
    title: "Get Numadelic's news",
    intro:
      "Now and then we will write to tell you what we are working on: progress on our studies, publications and new experiences. You can unsubscribe whenever you like.",
    firstName: "First name",
    lastName: "Surname",
    email: "Email",
    consentBefore: "I want to receive the Numadelic newsletter by email. I have read the",
    consentLink: "privacy policy",
    consentAfter: ".",
    submit: "Subscribe",
    sending: "Sending…",
    done: "Check your inbox: we have sent you a link to confirm your subscription. If you do not see it in a few minutes, look in your spam folder.",
    instagram: "You can also follow us on Instagram:",
    errors: {
      required: "This is required.",
      tooLong: "The text is too long.",
      invalidEmail: "Check the email address.",
      invalidName: "Check this field.",
      consent: "To subscribe, tick the box.",
      unavailable: "We cannot take more subscriptions right now. Please try again in a while.",
      failed: "We could not send you the confirmation email. Please try again later.",
      generic: "Something went wrong. Please try again later.",
    },
    confirm: {
      title: "Confirm your subscription",
      body: "Press the button to start receiving the Numadelic newsletter.",
      button: "Confirm subscription",
      done: "Done! You will receive the Numadelic newsletter.",
      already: "This subscription was already confirmed.",
      invalid: "This link is not valid or has expired. You can subscribe again from the form.",
      leaveNote: "Every newsletter has a link to unsubscribe whenever you like.",
    },
    leave: {
      title: "Unsubscribe from the newsletter",
      body: "Press the button and we will delete your address from our list.",
      button: "Unsubscribe",
      done: "Done. We have deleted your address and you will receive no more newsletters.",
      invalid: "This link is not valid.",
    },
  },
  gl: {
    meta: {
      title: "Boletín de Numadelic",
      description: "Recibe por correo as novidades de Numadelic: os nosos estudos, publicacións e experiencias.",
    },
    back: "Volver a numadelic.org",
    eyebrow: "Boletín",
    title: "Recibe as novidades de Numadelic",
    intro:
      "Escribirémosche de cando en vez para contarche en que estamos a traballar: os avances dos nosos estudos, publicacións e novas experiencias. Podes darte de baixa cando queiras.",
    firstName: "Nome",
    lastName: "Apelidos",
    email: "Correo electrónico",
    consentBefore: "Quero recibir o boletín de Numadelic por correo electrónico. Lin a",
    consentLink: "política de privacidade",
    consentAfter: ".",
    submit: "Subscribirme",
    sending: "Enviando…",
    done: "Revisa o teu correo: enviámosche unha ligazón para confirmar a subscrición. Se non a ves nuns minutos, mira no cartafol de spam.",
    instagram: "Tamén podes seguirnos en Instagram:",
    errors: {
      required: "Este dato é necesario.",
      tooLong: "O texto é demasiado longo.",
      invalidEmail: "Revisa o correo electrónico.",
      invalidName: "Revisa este dato.",
      consent: "Para subscribirte, marca a caixa.",
      unavailable: "Agora mesmo non podemos recibir máis subscricións. Téntao de novo nun anaco.",
      failed: "Non puidemos enviarche o correo de confirmación. Téntao de novo máis tarde.",
      generic: "Algo fallou. Téntao de novo máis tarde.",
    },
    confirm: {
      title: "Confirma a túa subscrición",
      body: "Preme o botón para comezar a recibir o boletín de Numadelic.",
      button: "Confirmar subscrición",
      done: "Listo! Xa recibirás o boletín de Numadelic.",
      already: "Esta subscrición xa estaba confirmada.",
      invalid: "Esta ligazón non é válida ou caducou. Podes volver subscribirte desde o formulario.",
      leaveNote: "Cada boletín trae unha ligazón para darte de baixa cando queiras.",
    },
    leave: {
      title: "Darte de baixa do boletín",
      body: "Preme o botón e borraremos o teu enderezo da nosa lista.",
      button: "Darme de baixa",
      done: "Feito. Borramos o teu enderezo e non recibirás máis boletíns.",
      invalid: "Esta ligazón non é válida.",
    },
  },
};

export const NUMADELIC_INSTAGRAM = { handle: "@numadelic", url: "https://www.instagram.com/numadelic" } as const;
