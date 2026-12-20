import type { PublicLocale } from "@/domain/locale";
import type { BlendMode, BodyGradient, FogTexture, VeinTexture, BodyRangeKey } from "@/domain/mirror";

/**
 * The breathing mirror at /meditate/mirror (D-177, D-193): the words that differ
 * from the breathing guide's (meditate.ts), whose phases, timer and panel it
 * shares. Spanish first; the Galician is a translation still to be reviewed
 * by a native speaker, like the guide's.
 */
export interface MirrorCopy {
  meta: { title: string; description: string };
  title: string;
  intro: string;
  camera: {
    enable: string;
    disable: string;
    /** The camera picker's name, for screen readers and as its tooltip. */
    choose: string;
    /** A camera the browser gives no name, numbered: "{n}". */
    unnamed: string;
    /** Under the button: what happens to the image. */
    privacy: string;
    starting: string;
    /** While the first visit downloads the body's tracking: "{n}" is the percent so far (D-194). */
    loading: string;
    denied: string;
    unavailable: string;
    /** The pose model could not load: the light breathes in the centre instead. */
    failed: string;
    /** No one in view. */
    frame: string;
    /** Too close to see the field round the body. */
    close: string;
  };
  /** The facilitator panel's "Cuerpo" tab, for tuning the body of light. */
  body: {
    tab: string;
    title: string;
    note: string;
    color: string;
    addColor: string;
    removeColor: string;
    gradient: string;
    gradients: Record<BodyGradient, string>;
    /** The aura's and the outline's colours (D-196): their label, and the three ways to colour them. */
    auraColor: string;
    outlineColor: string;
    colorModes: { smoke: string; solid: string; gradient: string };
    fogTexture: string;
    fogTextures: Record<FogTexture, string>;
    veinTexture: string;
    veinTextures: Record<VeinTexture, string>;
    /** Blending modes (D-197): one select each for the veins, the aura and the outline. */
    veinBlend: string;
    auraBlend: string;
    outlineBlend: string;
    blendModes: Record<BlendMode, string>;
    /** The facilitator's own texture (D-198). */
    texture: { upload: string; change: string; remove: string; note: string };
    /** The panel's blocks, so what belongs together sits together (D-198). */
    groups: { presets: string; smoke: string; fog: string; veins: string; aura: string; outline: string; motion: string; body: string };
    ranges: Record<BodyRangeKey, string>;
    reset: string;
  };
}

export const MIRROR_COPY: Record<PublicLocale, MirrorCopy> = {
  es: {
    meta: {
      title: "Numadelic · Respira con tu luz",
      description: "Un espejo para respirar: la luz se posa en tu corazón y la sala se disuelve en luz a medida que respiras.",
    },
    title: "Respira con tu luz",
    intro: "La luz se posa en tu corazón. Respira con ella y deja que el espejo se disuelva en luz.",
    camera: {
      enable: "Activar la cámara",
      disable: "Apagar la cámara",
      choose: "Elegir cámara",
      unnamed: "Cámara {n}",
      privacy: "La imagen se queda en tu dispositivo: no se graba ni se envía.",
      starting: "Preparando el espejo…",
      loading: "Preparando el espejo… {n} %",
      denied: "Sin acceso a la cámara. La luz respirará en el centro.",
      unavailable: "Este navegador no puede usar la cámara aquí. La luz respirará en el centro.",
      failed: "No se ha podido preparar el espejo. La luz respirará en el centro.",
      frame: "Colócate de frente, con los hombros a la vista.",
      close: "Aléjate un poco de la cámara.",
    },
    body: {
      tab: "Cuerpo",
      title: "Cuerpo de luz",
      note: "Solo en el espejo. Cada cambio se ve al momento; el enlace y las configuraciones guardadas lo conservan.",
      color: "Color",
      addColor: "Añadir un color",
      removeColor: "Quitar este color",
      gradient: "Degradado según",
      gradients: { density: "Intensidad del humo", height: "Altura del cuerpo", heart: "Distancia al corazón" },
      auraColor: "Color del aura",
      outlineColor: "Color del contorno",
      colorModes: { smoke: "Como el humo", solid: "Sólido", gradient: "Degradado" },
      fogTexture: "Textura de la niebla",
      fogTextures: { soft: "Suave", clouds: "Nubes", grain: "Grano fino", wisps: "Hebras", custom: "Propia" },
      veinTexture: "Textura de las venas",
      veinTextures: { caustic: "Cáusticas", threads: "Hilos", rings: "Anillos", plasma: "Plasma", custom: "Propia" },
      veinBlend: "Fusión de las venas",
      auraBlend: "Fusión del aura",
      outlineBlend: "Fusión del contorno",
      blendModes: { screen: "Pantalla", add: "Suma", lighten: "Aclarar", overlay: "Superponer", difference: "Diferencia", exclusion: "Exclusión" },
      texture: { upload: "Subir una textura", change: "Cambiar", remove: "Quitar", note: "La imagen se queda en este navegador." },
      groups: { presets: "Preajustes", smoke: "Humo", fog: "Niebla", veins: "Venas", aura: "Aura", outline: "Contorno", motion: "Movimiento", body: "Cuerpo" },
      ranges: {
        keep: "Cuerpo visible",
        reach: "Alcance del humo",
        density: "Densidad",
        fog: "Niebla",
        veins: "Venas",
        detail: "Detalle de las venas",
        depth: "Relieve",
        speed: "Velocidad",
        aura: "Aura",
        outline: "Contorno",
        trail: "Estela",
        swirl: "Remolino",
        motion: "Respuesta al movimiento",
        breath: "Pulso de la respiración",
        flow: "Flujo del color",
      },
      reset: "Restablecer el cuerpo",
    },
  },
  en: {
    meta: {
      title: "Numadelic · Breathe with your light",
      description: "A mirror to breathe with: the light settles on your heart, and the room dissolves into light as you breathe.",
    },
    title: "Breathe with your light",
    intro: "The light settles on your heart. Breathe with it and let the mirror dissolve into light.",
    camera: {
      enable: "Turn on the camera",
      disable: "Turn off the camera",
      choose: "Choose camera",
      unnamed: "Camera {n}",
      privacy: "The image stays on your device: it is never recorded or sent.",
      starting: "Preparing the mirror…",
      loading: "Preparing the mirror… {n}%",
      denied: "No access to the camera. The light will breathe in the centre.",
      unavailable: "This browser cannot use the camera here. The light will breathe in the centre.",
      failed: "The mirror could not be prepared. The light will breathe in the centre.",
      frame: "Face the camera, with your shoulders in view.",
      close: "Move back a little from the camera.",
    },
    body: {
      tab: "Body",
      title: "Body of light",
      note: "Mirror only. Every change shows at once; the link and saved setups keep it.",
      color: "Colour",
      addColor: "Add a colour",
      removeColor: "Remove this colour",
      gradient: "Gradient along",
      gradients: { density: "Smoke intensity", height: "Body height", heart: "Distance from the heart" },
      auraColor: "Aura colour",
      outlineColor: "Outline colour",
      colorModes: { smoke: "Same as the smoke", solid: "Solid", gradient: "Gradient" },
      fogTexture: "Fog texture",
      fogTextures: { soft: "Soft", clouds: "Clouds", grain: "Fine grain", wisps: "Wisps", custom: "Your own" },
      veinTexture: "Vein texture",
      veinTextures: { caustic: "Caustics", threads: "Threads", rings: "Rings", plasma: "Plasma", custom: "Your own" },
      veinBlend: "Vein blending",
      auraBlend: "Aura blending",
      outlineBlend: "Outline blending",
      blendModes: { screen: "Screen", add: "Add", lighten: "Lighten", overlay: "Overlay", difference: "Difference", exclusion: "Exclusion" },
      texture: { upload: "Upload a texture", change: "Change", remove: "Remove", note: "The picture stays in this browser." },
      groups: { presets: "Presets", smoke: "Smoke", fog: "Fog", veins: "Veins", aura: "Aura", outline: "Outline", motion: "Movement", body: "Body" },
      ranges: {
        keep: "Body visible",
        reach: "Smoke reach",
        density: "Density",
        fog: "Fog",
        veins: "Veins",
        detail: "Vein detail",
        depth: "Relief",
        speed: "Speed",
        aura: "Aura",
        outline: "Outline",
        trail: "Trail",
        swirl: "Swirl",
        motion: "Movement response",
        breath: "Breath pull",
        flow: "Colour flow",
      },
      reset: "Reset the body",
    },
  },
  gl: {
    meta: {
      title: "Numadelic · Respira coa túa luz",
      description: "Un espello para respirar: a luz pousa no teu corazón e a sala disólvese en luz mentres respiras.",
    },
    title: "Respira coa túa luz",
    intro: "A luz pousa no teu corazón. Respira con ela e deixa que o espello se disolva en luz.",
    camera: {
      enable: "Activar a cámara",
      disable: "Apagar a cámara",
      choose: "Escoller cámara",
      unnamed: "Cámara {n}",
      privacy: "A imaxe queda no teu dispositivo: non se grava nin se envía.",
      starting: "Preparando o espello…",
      loading: "Preparando o espello… {n} %",
      denied: "Sen acceso á cámara. A luz respirará no centro.",
      unavailable: "Este navegador non pode usar a cámara aquí. A luz respirará no centro.",
      failed: "Non se puido preparar o espello. A luz respirará no centro.",
      frame: "Ponte de fronte, cos ombreiros á vista.",
      close: "Afástate un pouco da cámara.",
    },
    body: {
      tab: "Corpo",
      title: "Corpo de luz",
      note: "Só no espello. Cada cambio vese ao momento; a ligazón e as configuracións gardadas consérvano.",
      color: "Cor",
      addColor: "Engadir unha cor",
      removeColor: "Quitar esta cor",
      gradient: "Degradado segundo",
      gradients: { density: "Intensidade do fume", height: "Altura do corpo", heart: "Distancia ao corazón" },
      auraColor: "Cor da aura",
      outlineColor: "Cor do contorno",
      colorModes: { smoke: "Como o fume", solid: "Sólida", gradient: "Degradado" },
      fogTexture: "Textura da néboa",
      fogTextures: { soft: "Suave", clouds: "Nubes", grain: "Gran fino", wisps: "Febras", custom: "Propia" },
      veinTexture: "Textura das veas",
      veinTextures: { caustic: "Cáusticas", threads: "Fíos", rings: "Aneis", plasma: "Plasma", custom: "Propia" },
      veinBlend: "Fusión das veas",
      auraBlend: "Fusión da aura",
      outlineBlend: "Fusión do contorno",
      blendModes: { screen: "Pantalla", add: "Suma", lighten: "Aclarar", overlay: "Superpoñer", difference: "Diferenza", exclusion: "Exclusión" },
      texture: { upload: "Subir unha textura", change: "Cambiar", remove: "Quitar", note: "A imaxe queda neste navegador." },
      groups: { presets: "Preaxustes", smoke: "Fume", fog: "Néboa", veins: "Veas", aura: "Aura", outline: "Contorno", motion: "Movemento", body: "Corpo" },
      ranges: {
        keep: "Corpo visible",
        reach: "Alcance do fume",
        density: "Densidade",
        fog: "Néboa",
        veins: "Veas",
        detail: "Detalle das veas",
        depth: "Relevo",
        speed: "Velocidade",
        aura: "Aura",
        outline: "Contorno",
        trail: "Estela",
        swirl: "Remuíño",
        motion: "Resposta ao movemento",
        breath: "Pulso da respiración",
        flow: "Fluxo da cor",
      },
      reset: "Restablecer o corpo",
    },
  },
};
