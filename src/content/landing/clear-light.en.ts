/**
 * English translation of clear-light.ts (D-063).
 *
 * STATUS: working draft, published at the founder's direction without native
 * editorial or ethics review. Spanish is the source text: the shape, the
 * `Missing` markers (reused by reference) and every `href`, `src` and `id` must
 * match clear-light.ts.
 */

import { LANDING_ES as ES, type FaqItem, type LandingCopy, type Stage } from "@/content/landing/clear-light";
import { RESEARCH_EN } from "@/content/landing/research";

export const LANDING_EN: LandingCopy = {
  RESEARCH: RESEARCH_EN,
  ACTIONS: {
    primaryCta: "Check if I can take part",
    exploreCta: "Participate in the study",
    eligibilityCta: "Requirements",
    contactCta: "Contact the team",
  },
  NAV: [
    { href: "#porque", label: "The study" },
    { href: "#incorporarse", label: "How to take part" },
    { href: "#elegibilidad", label: "Questions" },
    { href: "#equipo", label: "Team" },
  ],
  HERO: {
    // Removed at David's request (D-139): the criteria section already says it.
    eyebrow: "",
    headline: "Can immersive experiences transform how we relate to mortality?",
    support:
      "This research study investigates how shared experiences within Virtual Reality affect the mental health and well-being of people living with a serious illness.",
    reveal: {
      luminousAlt: "Six diffuse presences of blue-violet light arranged in a circle against a dark background.",
      physicalAlt:
        "Six people seated on chairs in a circle in a warm room, each with a Meta Quest 3 headset and controllers in their hands.",
    },
  },
  WHY: {
    headline: "When a serious illness changes everything.",
    body: "A serious illness can change how we relate to our body, how we relate to others, and how we relate to time. This study explores whether shared immersive experiences can create a space for presence, connection, and meaning in the face of this natural process.",
  },
  WHAT: {
    headline: "A guided experience to explore together.",
    body: "Clear Light is an experiential small-group program which combines video calls and immersive virtual reality sessions to explore life, identity, impermanence, meaning, and connection.",
    facts: ["Small group", "Human support", "Guided virtual reality"],
    film: {
      label: "A look at the project",
      play: "Play the video",
      posterAlt:
        "A person sitting cross-legged against a blue background, with a virtual reality headset and a controller in each hand.",
      captions: ES.WHAT.film.captions,
    },
  },
  STAGES: {
    heading: "Program stages",
    intro: "If you are assigned to the program group, you will follow these Clear Light stages: preparation, immersive experiences and integration.",
    approval: ES.STAGES.approval,
    items: [
      {
        code: "S0",
        name: "Preparation",
        description: "Getting ready, technically and personally, before starting.",
        media: {
          src: "/landing/media/etapa-s0-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "Two illustrated people pass a virtual reality headset between blue and violet leaves.",
        },
      },
      {
        code: "S1",
        name: "Orientation",
        description: "The group gets to know one another and places the experience in context.",
        media: {
          src: "/landing/media/etapa-s1-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "A participant follows an orientation session with a presentation and video call on her laptop.",
        },
      },
      {
        code: "S2",
        name: "Bodies of Light",
        description: "Exploring how it feels to have a body of light.",
        media: {
          src: "/landing/media/etapa-s2-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "A woman meditates with light in her chest and open palms, in front of a luminous silhouette.",
        },
      },
      {
        code: "S3",
        name: "Life",
        description: "Remembering your own story with attention and self-compassion.",
        media: {
          src: "/landing/media/etapa-s3-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "A filmstrip traces a life through a baby foot, a sneaker, a journal, a key and an older hand wearing a watch.",
        },
      },
      {
        code: "S4",
        name: "Beyond the Body",
        description: "Reflecting on the self, the body, and reality.",
        media: {
          src: "/landing/media/etapa-s4-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "A seated woman wears a virtual reality headset as a silhouette of light rises behind her.",
        },
      },
      {
        code: "S5",
        name: "Offering",
        description: "Letting go, giving thanks, and offering something meaningful to the group.",
        media: {
          src: "/landing/media/etapa-s5-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "A woman offers a light cupped in her hands, accompanied by four participants seated in a circle.",
        },
      },
      {
        code: "S6",
        name: "Group Integration",
        description: "Making sense of your experience and sharing what remains.",
        media: {
          src: "/landing/media/etapa-s6-editorial.webp",
          width: 1536,
          height: 1024,
          alt: "An older adult writes in a notebook while participating in a group video call.",
        },
      },
    ] as readonly Stage[],
  },
  TEAM: {
    eyebrow: "The Clear Light team",
    heading: "Meet the team.",
    body: [
      "Our team of qualified experts is here to help and support you through every stage of the study.",
    ],
    profile: "View profile",
    newTab: "opens in a new tab",
    pending: { name: "Name to come", role: "Role in the study", bio: "Short biography, still to be received." },
    previous: "Previous team members",
    next: "Next team members",
    members: [
      { role: "Director", bio: "David Glowacki is a cross-disciplinary researcher, whose interests span computer science, nanoscience, aesthetics, cultural theory, & spirituality." },
      { role: "Tech Lead", bio: "Dr. Joe Hardy is a co-founder and the Chief Science Officer at aNUma. Joe has a PhD in Cognitive Psychology from UC Berkeley, where he also received his MBA." },
      { role: "Experience Design Lead", bio: "Lama Karma is the Lead Facilitator and Experience Designer at aNUma. In this role he incorporates evidence-based practices and wisdom traditions into state-of-the-art experiential design." },
      { role: "Senior Researcher - Data analysis and Publications", bio: "Valerie did her PhD and early research career in cognitive neuroimaging at the Imperial College, UCL and Oxford University." },
      { role: "Logistics & Operations Lead", bio: "With a background in music and body awareness, Sila’s diverse professional history also encompasses event management, project coordination and language coaching." },
      { role: "Research Lead · Facilitation", bio: "Catherine obtained her biological degree and PhD in Neuroscience in Chile. She investigated the effects of meditation practice using electrophysiological measures. She has developed different postdoctoral projects at universities in Chile and Spain, recently working with virtual reality as a technology to support meditation practice." },
      { role: "Experience Design · Research Infrastructure · Facilitation", bio: "Researcher, immersive experience designer, and creative technologist exploring how immersive media and emerging technologies can support meaningful experiences, wellbeing, and human flourishing. Within Clear Light, he contributes to experience design, technical implementation, research infrastructure, and study delivery." },
      { role: "Research Assistant · Psychologist · Facilitator", bio: "I am a general health psychologist and hold a PhD in clinical and health psychology from the Universitat de València. I specialise in psycho-oncology, with clinical experience in the field." },
    ],
  },
  JOIN: {
    heading: "How to join the study",
    steps: [
      {
        numeral: "01",
        label: "Answer the questionnaire",
        body: "Share your interest through the Qualtrics form. Submitting it does not commit you to take part. In this first questionnaire, you will receive all the relevant information and sign the informed consent. The team will review your answers to see whether this study is suitable for you.",
      },
      {
        numeral: "02",
        label: "Talk to the team",
        body: "If the study is suitable for you, the team will go over the requirements with you, answer your questions, and explain the study.",
      },
      {
        numeral: "03",
      label: "Assignment to your group",
      body: "If you are selected to participate, you will be randomly assigned to one of the two study groups: the program group or the comparison group. We will explain what your assignment involves.",
    },
    {
      numeral: "04",
      label: "The program, from home",
      body: "If you are assigned to the program group, we will send the virtual reality headset to your home by courier, together with a paper copy of the informed consent for you to sign. In a first one-to-one video call, we will help you set it up and do the preparation session in virtual reality together. After that, all sessions take place remotely from your home. When you finish, you pack the headset and the signed consent in the same box and a courier collects it from your home, at no cost to you.",
    }
    ],
    supporting: "Showing interest does not commit you to take part.",
  },
  SPLIT: {
    eyebrow: "How the study works",
    heading: "Participants are randomly assigned.",
    body: [
      "As a randomized controlled trial, this study is carried out by separating people with similar diagnoses into two groups, and comparing how the health of the people in each group evolves with time.",
      "This helps us distinguish changes caused by the treatment from changes that may have happened anyway. To ensure that the comparison is scientifically valid, participants are assigned to a group at random.",
    ],
    branches: [
      {
        label: "Program group",
        lines: ["Takes part in the Clear Light program while continuing with their usual medical care.", "Completes the same assessments as the other group."],
        condition: ES.SPLIT.branches[0].condition,
      },
      {
        label: "Comparison group",
        lines: ["Continues with their usual medical care.", "Completes the same assessments as the other group. At the end of their participation, they will be offered a summary of the final study results and access to a Clear Light Solo virtual reality experience."],
        condition: ES.SPLIT.branches[1].condition,
      },
    ],
    labels: ES.SPLIT.labels,
    supporting: "Both groups are equally important to the study.",
    flip: "See the other group",
  },
  ELIGIBILITY: {
    heading: "Could this study be for me?",
    intro: "Learn more about the scientific foundations of this study",
    criteriaHeading: "Participation criteria",
    criteriaItems: ["Have a serious or advanced illness.", "Speak Spanish.", "Live in Spain."],
    criteriaText:
      "In the call with the team, we will review together whether the study suits you, according to all the criteria approved for the study.",
    criteria: ES.ELIGIBILITY.criteria,
    registry: ES.ELIGIBILITY.registry,
    investigator: ES.ELIGIBILITY.investigator,
    participantAlt:
      "A person sitting cross-legged on a woven rug, with a virtual reality headset and a controller in each hand; a violet aura surrounds them and a warm light glows at the center of their chest.",
    faq: [
      {
        id: "participar",
        topic: "How much time it takes",
        statements: [
          "If you are assigned to the program group, you will take part in 7 sessions of about an hour (between 45 and 90 minutes), one a week, over about 6 weeks.",
          "It is not a daily commitment: it is one session a week, from home, by video call or with the virtual reality headset.",
          "Both groups also answer some short questionnaires during the study. Before you start, we will give you the schedule with the dates.",
        ],
        pending: ES.ELIGIBILITY.faq[0].pending,
      },
      {
        id: "beneficios",
        topic: "Possible benefits and risks",
        statements: [
          "Although previous studies suggest that this experience could be beneficial, personal benefits are not guaranteed: we cannot assure you that taking part will benefit you directly.",
          "Participation is voluntary and will be unpaid.",
          "Before you decide, the team will explain the possible benefits, risks, and discomforts to you in detail.",
        ],
        pending: ES.ELIGIBILITY.faq[1].pending,
      },
      {
        id: "grupos",
        topic: "What each group receives",
        statements: [
          "Assignment is made at random: you cannot choose your group, and the team does not decide it either.",
          "Both groups complete the same assessments throughout the study and continue with their usual medical care.",
          "The program group takes part in Clear Light, and at the end of their participation the comparison group receives a PDF with the results and access to Clear Light Solo.",
        ],
        pending: ES.ELIGIBILITY.faq[2].pending,
      },
      {
        id: "gafas",
        topic: "Using the virtual reality headset",
        statements: [
          "If you are assigned to the program group, we send the headset to your home by courier, ready to use.",
          "In a first one-to-one video call, a member of the team explains how to use it and we do the preparation session together.",
          "When the program ends, a courier collects the headset from your home at no cost to you: the package already includes the return label.",
          "You take part in the entire program from home.",
          "If you have questions during the study, the team helps you.",
        ],
        pending: ES.ELIGIBILITY.faq[3].pending,
      },
      {
        id: "retirada",
        topic: "Voluntary participation and withdrawal",
        statements: [
          "You can ask questions before you decide.",
          "You can leave the study at any time, without having to give a reason.",
          "To take part, you will need to sign an informed consent, which provides you with all the information.",
        ],
        pending: ES.ELIGIBILITY.faq[4].pending,
      },
      {
        id: "datos",
        topic: "Confidentiality and data protection",
        statements: [
          "Your personal data will be handled confidentially and only for the purposes of the study.",
          "The team identifies each participant by a code, not by name. Questionnaire responses are stored in systems approved by the institution, separate from your contact details.",
          "You can ask to access, correct, or delete your data, and withdraw your consent at any time. You will find the details in the privacy policy and in the consent information.",
        ],
        pending: ES.ELIGIBILITY.faq[5].pending,
      },
      {
        id: "contacto",
        topic: "Contact and study registry",
        statements: [
          "When you complete the questionnaire, the team will get in touch with you.",
        ],
        pending: ES.ELIGIBILITY.faq[6].pending,
      },
    ] as readonly FaqItem[],
  },
  PARTNERS: {
    heading: "Sponsors and collaborators",
    items: [
      { name: ES.PARTNERS.items[0].name, logo: ES.PARTNERS.items[0].logo },
      { name: ES.PARTNERS.items[1].name, logo: ES.PARTNERS.items[1].logo },
      { name: ES.PARTNERS.items[2].name, logo: ES.PARTNERS.items[2].logo },
      { name: ES.PARTNERS.items[3].name, logo: ES.PARTNERS.items[3].logo },
      { name: ES.PARTNERS.items[4].name, logo: ES.PARTNERS.items[4].logo },
    ],
  },
  INVITATION: {
    heading: "Decide with all the information.",
    support: "Interested? Learn more.",
    qualtricsUrl: ES.INVITATION.qualtricsUrl,
    closed: "The interest questionnaire is not available at the moment.",
    footer: {
      navLabel: "Footer",
      tagline: "Research study on a group virtual reality program.",
      groups: [
        {
          heading: "The study",
          links: [
            { href: "#porque", label: "Study information" },
            { href: "#elegibilidad", label: "Frequently asked questions" },
            { href: "#contacto", label: "Contact" },
          ],
        },
        {
          heading: "Legal",
          links: [
            { href: "/clearlight/aviso-legal", label: "Legal notice and terms of use" },
            { href: "/clearlight/privacidad", label: "Privacy policy" },
            { href: "/clearlight/cookies", label: "Cookie policy" },
          ],
        },
      ],
      cookieSettings: "Cookie settings",
      still: { pause: "Pause animation", resume: "Resume animation" },
      copyright: "© Intangible Realities Lab 2026",
      privacy: ES.INVITATION.footer.privacy,
      version: ES.INVITATION.footer.version,
    },
    arcAlt: "An arc of six bodies of bluish light with a small orange fire at the center, against a dark background.",
  },
  APPLY: {
    eyebrow: "Interest questionnaire",
    title: "I want to take part in the study",
    intro:
      "First you leave your contact details, then you complete a short questionnaire on the study's platform. Showing interest does not commit you to taking part.",
    stepsLabel: "What will happen",
    steps: [
      {
        title: "First, your contact details",
        body: "You leave your name, email, phone number and the country you live in so the team can contact you. They are the only details this website keeps.",
      },
      {
        title: "Then, the questionnaire",
        body: "In the questionnaire you read the information about the study, decide whether to give your consent and answer some questions to see whether the study is right for you.",
      },
      {
        title: "Finally, the team gets in touch",
        body: "If you continue in the process, the study team will contact you.",
      },
    ],
    frame: {
      title: "Study interest questionnaire",
      note: "The questionnaire is hosted by Qualtrics, an external service. This website does not collect or store your answers.",
      open: "Open the questionnaire here",
      blocked: "To see the questionnaire here, accept the Qualtrics content.",
      accept: "Accept and open",
      newTab: "Open in a new tab",
      trouble: "Not displaying well, or prefer a full screen?",
    },
    form: {
      title: "Your contact details",
      intro: "We will only use them to contact you about the study. Please do not write anything about your health here.",
      firstName: "First name",
      lastName: "Surname",
      email: "Email",
      phone: "Phone",
      country: "Country of residence",
      countryPlaceholder: "Choose the country you live in",
      privacyBefore: "I have read the",
      privacyLink: "privacy policy",
      privacyAfter: " and agree that the study team may keep these details to contact me.",
      submit: "Continue to the questionnaire",
      sending: "Saving…",
      done: "Your details are saved. The questionnaire is next: complete it below to finish your application.",
      opening: "Your details are saved. Opening the questionnaire to finish your application…",
      openingLink: "If it does not open, click here",
      matchNote: "In the questionnaire, write your name, email and phone number exactly as you did here, so the team can match the two.",
      errors: {
        required: "This is required.",
        tooLong: "This text is too long.",
        invalidName: "Please check this.",
        invalidEmail: "Please check the email address.",
        invalidPhone: "Please check the phone number.",
        invalidCountry: "Please choose a country from the list.",
        privacy: "To continue, please accept the privacy policy.",
        closed: "The interest questionnaire is not available right now.",
        failed: "We could not save your details. Please try again later.",
      },
    },
    back: "Back to the start",
    meta: {
      title: "I want to take part in the study · Clear Light",
      description:
        "The Clear Light study's interest questionnaire, completed on the study's platform. Showing interest does not commit you to taking part.",
    },
  },
  CONTACT: {
    title: "Contact the team",
    intro: "Write to us if you have questions about the study.",
    name: "Name",
    email: "Email",
    message: "Message",
    healthNote: "Please do not include information about your health in the message.",
    privacyBefore: "We will use this information only to reply to you. See the",
    privacyLink: "privacy policy",
    submit: "Send message",
    close: "Close",
    unavailable: "We cannot receive messages right now. Please try again later.",
    sending: "Sending…",
    sentTitle: "Message sent",
    sent: "Thank you for writing to us. The study team will read your message and reply by email.",
    sentNote: "We keep your message only until we reply; after that it is deleted. If you do not find our reply, please check your spam folder too.",
    failed: "We could not send your message. Please try again later.",
    errors: {
      required: "This is required.",
      tooLong: "This text is too long.",
      invalidEmail: "Please check the email address.",
    },
  },
  CONSENT: {
    title: "Cookies and third-party content",
    body: "This website only uses the technical storage it needs to work. If you accept, we can also load the YouTube video and the Qualtrics questionnaire, which may store data in your browser.",
    accept: "Accept",
    reject: "Reject",
    policy: "Cookie policy",
    filmBlocked: "To watch the video, accept the YouTube content.",
    filmAccept: "Accept and play",
  },
  META: {
    title: "Clear Light · Research study",
    description:
      "Randomized controlled research study to evaluate a group virtual reality experience. Public information for people who are interested.",
  },
  LANGUAGE: {
    label: "Language",
  },
  HOLDING: {
    title: "Site in preparation",
    body: "The public information about the study will be published once it is approved.",
  },
};
