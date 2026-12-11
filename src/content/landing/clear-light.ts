/**
 * Working Spanish copy for the Clear Light recruitment landing page.
 *
 * STATUS: prototype copy, pending native editorial, clinical and ethics review
 * (docs/landing-page.md). Everything here comes from the V3 handoff content
 * model; nothing was invented. Where the protocol has not supplied a value the
 * entry is a `Missing` marker, which renders as a visible "FALTA CONTENIDO
 * APROBADO" placeholder in development and blocks the page in production.
 *
 * This is recruitment material, not study content: it is not the versioned
 * participant content served under /estudio (D-029), and it must not move into
 * messages/*.json, which hold staff UI strings (D-009). See D-042.
 *
 * Copy rules enforced by tests/landing-content.test.ts: no em or en dashes,
 * exactly two randomized groups described identically, one label per intent.
 *
 * Spanish is the source text. English and Galician translations
 * (clear-light.en.ts, clear-light.gl.ts, D-063) have the same shape, reuse
 * these `Missing` markers and share their `href`, `src` and `id` values; the
 * publication gate below is computed from this file alone, so it cannot differ
 * by language.
 */

import { LEGAL, legalMissing, type LegalCopy } from "@/content/landing/legal";
import { RESEARCH_ES } from "@/content/landing/research";
import { teamMissing, type TeamMemberCopy } from "@/content/landing/team";

export interface Missing {
  readonly missing: true;
  /** Stable key, listed in docs/landing-page.md. */
  readonly key: string;
  /** What the study team has to supply, in Spanish. */
  readonly needs: string;
}

const missing = (key: string, needs: string): Missing => ({ missing: true, key, needs });

export function isMissing(value: unknown): value is Missing {
  return typeof value === "object" && value !== null && (value as Missing).missing === true;
}

export const ACTIONS = {
  /**
   * The one recruitment intent, used where the destination is the final
   * invitation (SiteBar's nav CTA, the invitation section's own button) —
   * same label everywhere IT appears, per the landing copy test.
   */
  primaryCta: "Comprobar si puedo participar",
  /**
   * Hero's direct application action (D-090, 2026-09-29) — links to
   * /participar, not an in-page anchor. Deliberate override of the earlier
   * "hero only scrolls to the explanation" rule; see hero.tsx's comment.
   */
  exploreCta: "Participar en el estudio",
  /**
   * Hero's second button (2026-09-29 request) — anchors to #elegibilidad
   * (criteria, benefits, risks, FAQ), so the label says that rather than
   * reusing `primaryCta`, which now means something else here.
   */
  eligibilityCta: "Requisitos",
  contactCta: "Contactar con el equipo",
} as const;

export const NAV = [
  { href: "#porque", label: "El estudio" },
  { href: "#incorporarse", label: "Cómo participar" },
  { href: "#elegibilidad", label: "Preguntas" },
  { href: "#equipo", label: "Equipo" },
] as const;

export const HERO = {
  // Removed at David's request (D-139): the criteria section already says it.
  eyebrow: "",
  headline: "¿Puede una experiencia inmersiva transformar cómo nos relacionamos con la mortalidad?",
  support:
    "Este estudio investiga cómo una experiencia inmersiva y compartida influye en la salud mental y el bienestar de personas que viven con una enfermedad grave.",
  reveal: {
    /** Alt text for the layered still. No explicit toggle labels: the control was removed (D-054). */
    luminousAlt: "Seis presencias de luz azul violeta, difusas, dispuestas en círculo sobre un fondo oscuro.",
    physicalAlt:
      "Seis personas sentadas en sillas formando un círculo en una sala cálida, cada una con gafas Meta Quest 3 y mandos en las manos.",
  },
} as const;

export const WHY = {
  headline: "Cuando una enfermedad grave lo cambia todo.",
  body: "Una enfermedad grave puede cambiar la relación con el cuerpo, con el tiempo y con quienes queremos. Este estudio explora si una experiencia compartida puede crear un espacio de presencia, conexión y sentido ante este proceso natural.",
} as const;

export const WHAT = {
  headline: "Una experiencia guiada para explorar juntos.",
  body: "Clear Light es un programa experiencial para grupos reducidos. Combina preparación, encuentros por videollamada y sesiones inmersivas de realidad virtual para explorar la vida, la identidad, la impermanencia y la conexión.",
  facts: ["Pequeño grupo", "Acompañamiento humano", "Realidad virtual guiada"],
  film: {
    label: "Una mirada al proyecto",
    play: "Reproducir el vídeo",
    // D-060: a single participant, not the hero's circle of seven.
    posterAlt: "Una persona sentada con las piernas cruzadas sobre un fondo azul, con gafas de realidad virtual y un mando en cada mano.",
    /** Not rendered on the page; still blocks publication until approved. */
    captions: missing("SUBTITULOS_VIDEO", "Subtítulos o transcripción en español aprobados para el vídeo de la sección 3"),
  },
} as const;

export interface Stage {
  readonly code: string;
  readonly name: string;
  readonly description: string;
  /** One transparent editorial illustration per stage, with its intrinsic size. */
  readonly media: { readonly src: string; readonly width: number; readonly height: number; readonly alt: string };
}

/**
 * Where the phone's travelling light rests on each stage illustration
 * (light-journey.tsx, D-103): a light source or the scene's focus, as
 * percentages of the image's width and height. Keyed by file, so a replaced
 * illustration cannot silently keep its predecessor's point.
 */
export const STAGE_LIGHT_SPOTS: Readonly<Record<string, readonly [number, number]>> = {
  "/landing/media/etapa-s0-editorial.webp": [55, 50], // the headset changing hands
  "/landing/media/etapa-s1-editorial.webp": [67, 44], // the shared screen
  "/landing/media/etapa-s2-editorial.webp": [50, 53], // the light at the chest
  "/landing/media/etapa-s3-editorial.webp": [70, 27], // the sun behind the filmstrip
  "/landing/media/etapa-s4-editorial.webp": [70, 22], // the rising light-body
  "/landing/media/etapa-s5-editorial.webp": [51, 50], // the offering at the circle's centre
  "/landing/media/etapa-s6-editorial.webp": [82, 50], // the lamp on the desk
};

export const STAGES = {
  heading: "Etapas del Programa",
  intro: "Si te asignan al grupo del programa, recorrerás estas etapas de Clear Light: preparación, experiencias inmersivas e integración.",
  approval: missing("DESCRIPCION_ETAPAS", "Aprobación de los nombres y descripciones de las etapas S0 a S6"),
  items: [
    {
      code: "S0",
      name: "Preparación",
      description: "Puesta a punto técnica y personal antes de comenzar.",
      media: {
        src: "/landing/media/etapa-s0-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Dos personas ilustradas se entregan unas gafas de realidad virtual entre hojas azules y violetas.",
      },
    },
    {
      code: "S1",
      name: "Orientación",
      description: "El grupo se conoce y sitúa la experiencia.",
      media: {
        src: "/landing/media/etapa-s1-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Una participante sigue una sesión de orientación con una presentación y videollamada en su portátil.",
      },
    },
    {
      code: "S2",
      name: "Cuerpos de Luz",
      description: "Explorar cómo se siente habitar una forma hecha de luz.",
      media: {
        src: "/landing/media/etapa-s2-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Una mujer medita con luz en el pecho y las palmas abiertas, ante una silueta luminosa.",
      },
    },
    {
      code: "S3",
      name: "Vida",
      description: "Recorrer la propia historia con atención y autocompasión.",
      media: {
        src: "/landing/media/etapa-s3-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Una tira de película recorre la vida con un pie infantil, una zapatilla, un diario, una llave y una mano mayor con reloj.",
      },
    },
    {
      code: "S4",
      name: "Más Allá del Cuerpo",
      description: "Reflexionar sobre el yo, el cuerpo y la realidad.",
      media: {
        src: "/landing/media/etapa-s4-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Una mujer sentada lleva gafas de realidad virtual mientras una silueta de luz se eleva detrás de ella.",
      },
    },
    {
      code: "S5",
      name: "Ofrenda",
      description: "Soltar, agradecer y ofrecer algo significativo al grupo.",
      media: {
        src: "/landing/media/etapa-s5-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Una mujer ofrece una luz entre sus manos, acompañada por cuatro participantes sentados en círculo.",
      },
    },
    {
      code: "S6",
      name: "Integración Grupal",
      description: "Dar sentido a lo vivido y compartir lo que permanece.",
      media: {
        src: "/landing/media/etapa-s6-editorial.webp",
        width: 1536,
        height: 1024,
        alt: "Una persona mayor escribe en un cuaderno mientras participa en una videollamada de grupo.",
      },
    },
  ] as readonly Stage[],
} as const;

export const JOIN = {
  heading: "Cómo incorporarse al estudio",
  steps: [
    {
      numeral: "01",
      label: "Responde el cuestionario",
      body: "Comparte tu interés mediante el formulario de Qualtrics. Enviarlo no te compromete a participar. En ese primer cuestionario se te entregará toda la información y deberás firmar el consentimiento informado. El equipo tiene que revisar tus respuestas primero para ver si este estudio es adecuado para ti.",
    },
    {
      numeral: "02",
      label: "Habla con el equipo",
      body: "Si el estudio es adecuado para ti, el equipo revisará contigo los requisitos, resolverá tus dudas y te explicará el estudio.",
    },
    {
      numeral: "03",
      label: "Asignación a tu grupo",
      body: "Si resultas seleccionado/a para participar, se te asignará al azar a uno de los dos grupos del estudio: el grupo del programa o el grupo de comparación. Te explicaremos qué implica tu asignación.",
    },
    {
      numeral: "04",
      label: "El programa, desde tu casa",
      // Headsets travel by courier with a return label (D-154), not by home visit.
      body: "Si te asignan al grupo del programa, te enviaremos a casa por mensajería las gafas de realidad virtual, junto con el consentimiento informado en papel para que lo firmes. En una primera sesión individual por videollamada te acompañaremos a ponerlas en marcha y haremos juntos la sesión de preparación en realidad virtual. Después, todas las sesiones serán a distancia desde tu casa. Al terminar, guardas las gafas y el consentimiento firmado en el mismo paquete y la mensajería pasa a recogerlo por tu casa, sin coste para ti.",
    }
  ],
  supporting: "Mostrar interés no te compromete a participar.",
} as const;

/** One definition for both branches, with the same number of lines (D-042, D-049). */
export interface Branch {
  readonly label: string;
  /**
   * Working draft (founder wording, D-050). The control line states that the
   * control group receives a similar experience, which must match the
   * protocol. `condition` keeps blocking publication until the study team
   * approves it.
   */
  readonly lines: readonly [string, string];
  readonly condition: Missing;
}

export const SPLIT = {
  eyebrow: "Los dos grupos del estudio",
  heading: "La asignación se realiza de forma aleatoria.",
  body: [
    "Este estudio es un ensayo controlado aleatorizado. Para saber si un programa funciona, hay que compararlo con otra situación. Por eso, formamos dos grupos de personas en circunstancias parecidas, y es el azar el que decide a qué grupo pertenece cada participante. Al final del estudio, comparamos cómo se encuentra cada grupo.",
    "Así podemos distinguir qué cambios se deben al programa y cuáles habrían ocurrido de todos modos. Para que la comparación sea justa, nadie elige su grupo.",
  ],
  branches: [
    {
      label: "Grupo del programa",
      lines: ["Participa en el programa Clear Light durante el estudio.", "Continúa con su seguimiento médico habitual. Con las mismas medidas que el otro grupo."],
      condition: missing("CONDICION_GRUPO_PROGRAMA", "Descripción aprobada del grupo del programa"),
    },
    {
      label: "Grupo de comparación",
      lines: ["Continúa con su seguimiento médico habitual.", "Con las mismas medidas que el otro grupo. Al finalizar su participación, se le ofrecerá de forma opcional un PDF con los resultados y acceso a la experiencia de realidad virtual «Clear Light Solo»."],
      condition: missing("CONDICION_GRUPO_CONTROL", "Descripción aprobada del grupo control"),
    },
  ] as readonly [Branch, Branch],
  labels: missing("ETIQUETAS_GRUPOS", "Nombres aprobados de los dos grupos"),
  supporting: "Los dos grupos tienen la misma importancia para el estudio.",
  /** Phone only: the two groups share one card, and this turns it over (D-103). */
  flip: "Ver el otro grupo",
} as const;

export interface FaqItem {
  readonly id: string;
  readonly topic: string;
  /**
   * Working answer (founder-chosen drafts, D-051). General wording only: no
   * criterion, duration, risk or contact detail the protocol has not supplied.
   */
  readonly statements: readonly string[];
  /** Not rendered (D-051); still blocks publication until the protocol value is approved. */
  readonly pending: Missing;
}

export const ELIGIBILITY = {
  heading: "¿Este estudio puede ser para mí?",
  intro: "Este estudio se centra en España. La elegibilidad se confirma con el equipo. Aquí puedes revisar los criterios aprobados y las preguntas más frecuentes.",
  criteriaHeading: "Criterios de participación",
  /**
   * Criteria supplied by the founder (2026-09-15, D-051). Not necessarily the
   * full protocol list (no exclusions yet), so the text below remits the rest
   * to the call and `criteria` keeps blocking publication.
   */
  criteriaItems: ["Tener una enfermedad grave o avanzada.", "Hablar castellano.", "Vivir en España."],
  criteriaText:
    "En la llamada con el equipo revisaremos juntos si el estudio encaja contigo, según todos los criterios aprobados para el estudio.",
  criteria: missing("CRITERIOS", "Criterios de inclusión y exclusión aprobados"),
  
  registry: missing("REGISTRO", "Registro público e identificador del estudio"),
  investigator: missing("EQUIPO", "Investigador responsable, promotor y centro"),
  participantAlt:
    "Una persona sentada con las piernas cruzadas sobre una alfombra tejida, con unas gafas de realidad virtual y un mando en cada mano; un aura violeta la envuelve y una luz cálida brilla en el centro del pecho.",
  faq: [
    {
      id: "participar",
      // The direct answer to "how much time a day?" (D-154), from the
      // programme configured in the Hub: S0 to S6, weekly, 45 to 90 minutes.
      topic: "Cuánto tiempo hay que dedicarle",
      statements: [
        "Si te asignan al grupo del programa, participarás en 7 sesiones de alrededor de una hora (entre 45 y 90 minutos), una por semana, durante unas 6 semanas.",
        "No es una dedicación diaria: es una sesión a la semana, desde casa, por videollamada o con las gafas de realidad virtual.",
        "Además, los dos grupos responden unos cuestionarios breves a lo largo del estudio. Antes de empezar te daremos el calendario con las fechas.",
      ],
      pending: missing("DEDICACION", "Duración total, número y formato de las sesiones, lugar y dedicación"),
    },
    {
      id: "beneficios",
      topic: "Posibles beneficios y riesgos",
      statements: [
        // Founder wording (D-052), in the page's "tú" register.
        "Aunque estudios previos sugieren que esta experiencia podría resultar beneficiosa, no se garantizan beneficios personales: no es posible asegurar que participar te aporte un beneficio directo.",
        "La participación es voluntaria y no será remunerada.",
        "Antes de decidir, el equipo te explicará con detalle los posibles beneficios, riesgos y molestias.",
      ],
      pending: missing("RIESGOS", "Posibles beneficios, riesgos, molestias y cargas aprobados"),
    },
    {
      id: "grupos",
      topic: "Qué recibe cada grupo",
      statements: [
        "La asignación se realiza al azar: no puedes elegir tu grupo y el equipo tampoco lo decide.",
        "Los dos grupos responden las mismas medidas a lo largo del estudio y siguen con su seguimiento médico habitual.",
        "El grupo del programa participa en Clear Light y el grupo de comparación al final de su participación, recibe un PDF con los resultados y acceso a Clear Light Solo.",
      ],
      pending: missing("CONDICION_GRUPOS", "Descripción aprobada de lo que recibe cada grupo"),
    },
    {
      id: "gafas",
      topic: "Uso de las gafas de realidad virtual",
      statements: [
        "Si te asignan al grupo del programa, te enviamos las gafas a casa por mensajería, listas para usar.",
        "En una primera sesión individual por videollamada, una persona del equipo te explica cómo usarlas y hacemos juntos la sesión de preparación.",
        "Al terminar el programa, la mensajería pasa a recoger las gafas por tu casa, sin coste para ti: el paquete ya incluye la etiqueta de devolución.",
        "Participas en todo el programa desde casa.",
        "Si tienes dudas durante el estudio, el equipo te ayuda.",
      ],
      pending: missing("EQUIPAMIENTO", "Entrega, configuración y devolución del equipo, y adaptaciones de accesibilidad"),
    },
    {
      id: "retirada",
      topic: "Participación voluntaria y retirada",
      statements: [
        "Puedes hacer preguntas antes de decidir.",
        "Puedes dejar el estudio en cualquier momento, sin tener que dar explicaciones.",
        "Para participar, deberás firmar un consentimiento informado en el que se te entrega toda la información.",
      ],
      pending: missing("RETIRADA", "Procedimiento aprobado de retirada y de contacto"),
    },
    {
      id: "datos",
      topic: "Confidencialidad y protección de datos",
      statements: [
        "Tus datos personales se tratarán de forma confidencial y solo para los fines del estudio.",
        "El equipo identifica a cada participante con un código, no con su nombre. Las respuestas de los cuestionarios se guardan en sistemas aprobados por la institución, separadas de tus datos de contacto.",
        "Puedes pedir acceder a tus datos, corregirlos o suprimirlos, y retirar tu consentimiento en cualquier momento. Encontrarás los detalles en la política de privacidad y en la información de consentimiento.",
      ],
      pending: missing("PROTECCION_DATOS", "Aprobación del texto de confidencialidad y protección de datos por el DPO o el comité de ética"),
    },
    {
      id: "contacto",
      topic: "Contacto y registro del estudio",
      statements: [
        "Cuando completes el cuestionario, el equipo se pondrá en contacto contigo.",
      ],
      pending: missing("CONTACTO", "Correo electrónico y teléfono del estudio, vía alternativa de contacto y enlace al registro"),
    },
  ] as readonly FaqItem[],
} as const;

export interface Partner {
  readonly name: string;
  /** One logo under /landing/media/partners, sized for a dark ground. */
  readonly logo: { readonly src: string; readonly width: number; readonly height: number };
}

/**
 * Research partners (D-077, added at the team's request alongside the hero
 * simplification). Institutional, not participant-facing explanation: names
 * and marks only, no claim about what each partner does on the study. One
 * undifferentiated row (D-114): the funder is a collaborator like the rest,
 * first in line. Sits just above the footer, after the final invitation.
 */
export const PARTNERS = {
  heading: "Patrocinadores y colaboradores",
  items: [
    { name: "Tiny Blue Dot Foundation", logo: { src: "/landing/media/partners/tiny-blue-dot-foundation.png", width: 1500, height: 308 } },
    { name: "CiTIUS · Centro Singular de Investigación en Tecnoloxías Intelixentes", logo: { src: "/landing/media/partners/citius.png", width: 3367, height: 1218 } },
    { name: "Xunta de Galicia", logo: { src: "/landing/media/partners/xunta-de-galicia.png", width: 7000, height: 2000 } },
    { name: "Universidade de Santiago de Compostela", logo: { src: "/landing/media/partners/usc.webp", width: 3840, height: 2498 } },
    { name: "Intangible Realities Laboratory", logo: { src: "/landing/media/partners/irl.png", width: 280, height: 140 } },
  ] as readonly Partner[],
} as const;

export const INVITATION = {
  heading: "Decide con toda la información.",
  support: "Mostrar interés no equivale a dar consentimiento.",
  qualtricsUrl: missing("URL_QUALTRICS", "URL de producción del cuestionario Qualtrics (studies.screening_url)"),
  closed: "El cuestionario de interés no está disponible en este momento.",
  footer: {
    /** Accessible name of the footer navigation. */
    navLabel: "Pie de página",
    tagline: "Estudio de investigación sobre un programa grupal de realidad virtual.",
    groups: [
      {
        heading: "El estudio",
        links: [
          { href: "#porque", label: "Información del estudio" },
          { href: "#elegibilidad", label: "Preguntas frecuentes" },
          { href: "#contacto", label: "Contacto" },
        ],
      },
      {
        heading: "Legal",
        links: [
          { href: "/clearlight/aviso-legal", label: "Aviso legal y condiciones de uso" },
          { href: "/clearlight/privacidad", label: "Política de privacidad" },
          { href: "/clearlight/cookies", label: "Política de cookies" },
        ],
      },
    ],
    cookieSettings: "Configurar cookies",
    still: { pause: "Pausar animación", resume: "Reanudar animación" },
    copyright: "© Intangible Realities Lab 2026",
    /** The policy page exists (D-052); its text still needs legal approval. */
    privacy: missing("PRIVACIDAD", "Aprobación legal de la política de privacidad"),
    /** Not rendered (D-052); still blocks publication. */
    version: missing("VERSION_MATERIAL", "Versión y fecha del material de reclutamiento"),
  },
  arcAlt: "Un arco de seis cuerpos de luz azulada con un pequeño fuego naranja en el centro, sobre fondo oscuro.",
} as const;

/**
 * The page behind the primary CTA (D-085, D-086): first name, email and phone,
 * kept by the study team to contact the person; then the Qualtrics
 * questionnaire framed inside the site, loaded on a click and with
 * third-party consent. Everything answered in the questionnaire stays there.
 */
export const APPLY = {
  eyebrow: "Cuestionario de interés",
  /**
   * The page's own H1 (2026-09-29 request) — distinct from `ACTIONS.primaryCta`
   * on purpose: this page is for someone who already thinks they fit the
   * criteria and is ready to apply, not someone still checking. Anywhere
   * else that still says "Comprobar si puedo participar" is unchanged.
   */
  title: "Quiero participar en el estudio",
  intro:
    "Primero nos dejas tus datos de contacto y después completas un cuestionario breve en la plataforma del estudio. Mostrar interés no te compromete a participar.",
  stepsLabel: "Qué va a pasar",
  steps: [
    {
      title: "Primero, tus datos de contacto",
      body: "Nos dejas tu nombre, tu correo, tu teléfono y el país donde vives para que el equipo pueda contactarte. Son los únicos datos que guarda esta web.",
    },
    {
      title: "Después, el cuestionario",
      body: "En el cuestionario lees la información del estudio, decides si das tu consentimiento y respondes a unas preguntas para ver si el estudio es adecuado para ti.",
    },
    {
      title: "Por último, el equipo te contacta",
      body: "Si continúas en el proceso, el equipo del estudio se pondrá en contacto contigo.",
    },
  ],
  frame: {
    title: "Cuestionario de interés del estudio",
    note: "El cuestionario lo aloja Qualtrics, un servicio externo. Esta web no recoge ni guarda tus respuestas.",
    open: "Abrir el cuestionario aquí",
    blocked: "Para ver el cuestionario aquí, acepta el contenido de Qualtrics.",
    accept: "Aceptar y abrir",
    newTab: "Abrir en una pestaña nueva",
    trouble: "¿No se ve bien o prefieres otra pantalla?",
  },
  form: {
    title: "Tus datos de contacto",
    intro: "Solo los usaremos para contactarte sobre el estudio. No escribas aquí nada sobre tu salud.",
    firstName: "Nombre",
    lastName: "Apellidos",
    email: "Correo electrónico",
    phone: "Teléfono",
    country: "País de residencia",
    countryPlaceholder: "Elige el país donde vives",
    privacyBefore: "He leído la",
    privacyLink: "política de privacidad",
    privacyAfter: " y acepto que el equipo del estudio guarde estos datos para contactarme.",
    submit: "Continuar al cuestionario",
    sending: "Guardando…",
    /**
     * After the details are saved the questionnaire opens on its own (D-166):
     * framed here with third-party consent, otherwise in this tab. "done"
     * heads the frame, "opening" covers the moment before Qualtrics loads.
     * Both say the application is not finished yet: people read the old
     * "Gracias" as the end and never opened the questionnaire.
     */
    done: "Tus datos están guardados. Ahora falta el cuestionario: complétalo aquí debajo para terminar tu solicitud.",
    opening: "Tus datos están guardados. Abriendo el cuestionario para terminar tu solicitud…",
    openingLink: "Si no se abre, pulsa aquí",
    matchNote: "En el cuestionario, escribe tu nombre, tu correo y tu teléfono igual que aquí: así el equipo podrá relacionar las dos solicitudes.",
    errors: {
      required: "Este dato es necesario.",
      tooLong: "El texto es demasiado largo.",
      invalidName: "Revisa este dato.",
      invalidEmail: "Revisa el correo electrónico.",
      invalidPhone: "Revisa el teléfono.",
      invalidCountry: "Elige un país de la lista.",
      privacy: "Para continuar, acepta la política de privacidad.",
      closed: "El cuestionario de interés no está disponible en este momento.",
      failed: "No hemos podido guardar tus datos. Inténtalo de nuevo más tarde.",
    },
  },
  back: "Volver al inicio",
  meta: {
    title: "Quiero participar en el estudio · Clear Light",
    description:
      "Cuestionario de interés del estudio Clear Light, que se completa en la plataforma del estudio. Mostrar interés no te compromete a participar.",
  },
} as const;

/**
 * The contact dialog (D-052, wired to the Hub inbox in D-088). Submitting stores
 * the question in the Hub, where staff answer it by email; the text is erased
 * once it is answered.
 */
export const CONTACT = {
  title: "Contactar con el equipo",
  intro: "Escríbenos si tienes dudas sobre el estudio.",
  name: "Nombre",
  email: "Correo electrónico",
  message: "Mensaje",
  healthNote: "Por favor, no incluyas información sobre tu salud en el mensaje.",
  privacyBefore: "Usaremos estos datos solo para responderte. Consulta la",
  privacyLink: "política de privacidad",
  submit: "Enviar mensaje",
  close: "Cerrar",
  sending: "Enviando…",
  sentTitle: "Mensaje enviado",
  sent: "Gracias por escribirnos. El equipo del estudio leerá tu mensaje y te responderá por correo electrónico.",
  sentNote: "Guardamos tu mensaje solo hasta que te respondamos; después se borra. Si no encuentras nuestra respuesta, revisa también la carpeta de spam.",
  unavailable: "Ahora mismo no podemos recibir mensajes. Inténtalo de nuevo más tarde.",
  failed: "No hemos podido enviar tu mensaje. Inténtalo de nuevo más tarde.",
  errors: {
    required: "Este dato es necesario.",
    tooLong: "El texto es demasiado largo.",
    invalidEmail: "Revisa el correo electrónico.",
  },
} as const;

/**
 * Cookie and third-party consent (D-052). The page sets no cookies of its own;
 * the only optional content is the section 3 YouTube film and, since D-085,
 * the Qualtrics questionnaire framed on /participar.
 */
export const CONSENT = {
  title: "Cookies y contenido de terceros",
  body: "Esta web solo usa el almacenamiento técnico necesario para funcionar. Si lo aceptas, también podremos cargar el vídeo de YouTube y el cuestionario de Qualtrics, que pueden guardar datos en tu navegador.",
  accept: "Aceptar",
  reject: "Rechazar",
  policy: "Política de cookies",
  filmBlocked: "Para ver el vídeo, acepta el contenido de YouTube.",
  filmAccept: "Aceptar y reproducir",
} as const;

export const META = {
  title: "Clear Light · Estudio de investigación",
  description:
    "Estudio de investigación con asignación aleatoria sobre una experiencia grupal de realidad virtual. Información pública para personas interesadas.",
} as const;

/** The introduction is a draft; the eight people's details are still to come (team.ts, D-107). */
export const TEAM = {
  eyebrow: "El equipo de Clear Light",
  heading: "Conoce al equipo.",
  body: [
    "Unimos investigación, diseño de experiencias y tecnología para dar forma a Clear Light y acompañarte en cada etapa del estudio.",
  ],
  /** The link under each person, followed for a screen reader by their name. */
  profile: "Ver perfil",
  newTab: "se abre en una nueva pestaña",
  /** Shown in a slot the team has not filled in yet (development only: the page is not published meanwhile). */
  pending: { name: "Nombre pendiente", role: "Rol en el estudio", bio: "Biografía breve, pendiente de recibir." },
  /**
   * Each person's role and short biography, in the order of TEAM_MEMBERS
   * (team.ts). Translated from the English the founder supplied, except the
   * last, which was supplied in Spanish. A missing role has not been supplied.
   */
  previous: "Equipo anterior",
    next: "Equipo siguiente",
    members: [
    { role: "Director", bio: "David Glowacki es un investigador interdisciplinar cuyos intereses abarcan la informática, la nanociencia, la estética, la teoría cultural y la espiritualidad." },
    { role: "Responsable de tecnología", bio: "El Dr. Joe Hardy es cofundador y director científico de aNUma. Es doctor en Psicología Cognitiva por la Universidad de California en Berkeley, donde también obtuvo su MBA." },
    { role: "Responsable de diseño de experiencias", bio: "Lama Karma es facilitador principal y diseñador de experiencias en aNUma. En este papel incorpora prácticas basadas en la evidencia y tradiciones de sabiduría a un diseño de experiencias de vanguardia." },
    { role: "Investigadora sénior - Análisis de datos y publicaciones", bio: "Valérie realizó su doctorado y los primeros años de su carrera investigadora en neuroimagen cognitiva en el Imperial College, el UCL y la Universidad de Oxford." },
    { role: "Responsable de logística y operaciones", bio: "Con formación en música y conciencia corporal, la variada trayectoria profesional de Sila abarca también la gestión de eventos, la coordinación de proyectos y el coaching de idiomas." },
    { role: "Responsable de investigación · Facilitación", bio: "Catherine obtuvo su licenciatura en Biología y su doctorado en Neurociencia en Chile. Investigó los efectos de la práctica de la meditación mediante medidas electrofisiológicas. Ha desarrollado distintos proyectos posdoctorales en universidades de Chile y España, y recientemente trabaja con la realidad virtual como tecnología de apoyo a la práctica de la meditación." },
    { role: "Diseño de experiencias · Infraestructura de investigación · Facilitación", bio: "Investigador, diseñador de experiencias inmersivas y tecnólogo creativo que explora cómo los medios inmersivos y las tecnologías emergentes pueden favorecer experiencias significativas, bienestar y desarrollo humano. En Clear Light, contribuye al diseño de experiencias, la implementación técnica, la infraestructura de investigación y la realización del estudio." },
    { role: "Asistente de investigación · Psicóloga · Facilitadora", bio: "Soy psicóloga general sanitaria y doctora (PhD) en psicología clínica y de la salud por la Universitat de València. Especializada en psicooncología con experiencia clínica en el ámbito." },
  ] as readonly TeamMemberCopy[],
} as const;

/** The language switch (D-063). Language names are endonyms, in src/domain/locale.ts. */
export const LANGUAGE = {
  label: "Idioma",
} as const;

/** Shown in production instead of any public page while an approval is missing. */
export const HOLDING = {
  title: "Sitio en preparación",
  body: "La información pública del estudio se publicará cuando esté aprobada.",
} as const;

/** The whole Spanish page, as one value of the shape every translation has. */
export const LANDING_ES = {
  ACTIONS,
  NAV,
  HERO,
  WHY,
  WHAT,
  STAGES,
  JOIN,
  SPLIT,
  ELIGIBILITY,
  TEAM,
  PARTNERS,
  RESEARCH: RESEARCH_ES,
  INVITATION,
  APPLY,
  CONTACT,
  CONSENT,
  META,
  LANGUAGE,
  HOLDING,
} as const;

/** `T` with every string literal widened to `string`, so a translation can type-check against it. */
type Translatable<T> = T extends string ? string : T extends object ? { readonly [K in keyof T]: Translatable<T[K]> } : T;

export type LandingCopy = Translatable<typeof LANDING_ES>;

/**
 * Every unresolved value on the page, in one list. Rendered as placeholders in
 * development; in production the page refuses to publish while it is non-empty.
 */
export function missingContentList(resolved: { qualtricsUrl: string | null } = { qualtricsUrl: null }): readonly Missing[] {
  const seen = new Map<string, Missing>();
  const add = (m: Missing) => {
    if (!seen.has(m.key)) seen.set(m.key, m);
  };
  add(WHAT.film.captions);
  add(STAGES.approval);
  for (const b of SPLIT.branches) add(b.condition);
  add(SPLIT.labels);
  add(ELIGIBILITY.criteria);
  add(ELIGIBILITY.registry);
  add(ELIGIBILITY.investigator);
  for (const f of ELIGIBILITY.faq) add(f.pending);
  // The Qualtrics URL is configuration (studies.screening_url), so it is only
  // missing while no open study has one.
  if (!resolved.qualtricsUrl) add(INVITATION.qualtricsUrl);
  add(INVITATION.footer.privacy);
  add(INVITATION.footer.version);
  for (const m of legalMissing()) add(m);
  for (const m of teamMissing(TEAM.members)) add(m);
  return [...seen.values()];
}

/** Every visible string of one language's page and legal texts, for the copy tests. */
export function visibleStrings(copy: LandingCopy = LANDING_ES, legal: LegalCopy = LEGAL): readonly string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      if (isMissing(v)) {
        out.push(v.needs);
        return;
      }
      Object.values(v).forEach(walk);
    }
  };
  walk({ copy, legal });
  return out;
}
