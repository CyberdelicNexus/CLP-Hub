/**
 * The breathing mirror (D-177): the /meditate light placed on the heart of the
 * person in front of the camera. Pure, so the page and the tests share it.
 *
 * Nothing here sees an image. It works on the body points a pose model gives
 * (normalised 0..1 across the camera frame) and on sizes in pixels. Like the
 * breathing guide (breathing.ts), it is a general relaxation aid for anyone
 * who opens the page, not a study protocol, and nothing is stored.
 */

/** The pose model's points for the two shoulders (MediaPipe Pose numbering). */
export const LEFT_SHOULDER = 11;
export const RIGHT_SHOULDER = 12;
/** Below this the model is guessing where a shoulder is (out of frame, hidden). */
export const MIN_VISIBILITY = 0.5;
/**
 * The heart centre, in shoulder widths below the middle of the shoulders: on
 * the breastbone, roughly level with the heart. On the midline rather than to
 * the left, so the light sits where people put their hands for the practice.
 */
export const HEART_DROP = 0.4;
/** The light's width at rest (the guide's scale 1), in shoulder widths. */
export const ORB_SPAN = 0.55;
/** Shoulders wider than this share of the frame: the person is too close to see the field around them. */
export const TOO_CLOSE = 0.6;

export interface BodyPoint {
  x: number;
  y: number;
  visibility?: number;
}

/** Where the heart is in a source image, in its pixels, and how wide the shoulders are there. */
export interface Heart {
  x: number;
  y: number;
  span: number;
}

/**
 * The heart from a pose's points, or null when the shoulders cannot both be
 * seen. `width` and `height` are the image's, so the shoulder line is measured
 * in real proportions whatever the frame's shape.
 */
export function heartFrom(points: readonly BodyPoint[], width: number, height: number): Heart | null {
  const left = points[LEFT_SHOULDER];
  const right = points[RIGHT_SHOULDER];
  if (!left || !right) return null;
  if ((left.visibility ?? 1) < MIN_VISIBILITY || (right.visibility ?? 1) < MIN_VISIBILITY) return null;
  const lx = left.x * width;
  const ly = left.y * height;
  const rx = right.x * width;
  const ry = right.y * height;
  const dx = lx - rx;
  const dy = ly - ry;
  const span = Math.hypot(dx, dy);
  if (span < 1) return null;
  // At right angles to the shoulder line, down the body (y grows downwards), so a tilt carries the heart with it.
  let nx = -dy / span;
  let ny = dx / span;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return { x: (lx + rx) / 2 + nx * HEART_DROP * span, y: (ly + ry) / 2 + ny * HEART_DROP * span, span };
}

export type Framing = "none" | "close" | "ok";

/** Whether the person is in view, and not so close that the field around them is cut off. */
export function framingOf(heart: Heart | null, sourceWidth: number): Framing {
  if (!heart) return "none";
  return heart.span > TOO_CLOSE * sourceWidth ? "close" : "ok";
}

/* ----------------------------------------------------------- the frame */

/** How a source image fills a view of another shape: enlarged until it covers it, centred, the overflow cut. */
export interface Fit {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function coverFit(sourceWidth: number, sourceHeight: number, viewWidth: number, viewHeight: number): Fit {
  const scale = Math.max(viewWidth / sourceWidth, viewHeight / sourceHeight);
  return { scale, offsetX: (viewWidth - sourceWidth * scale) / 2, offsetY: (viewHeight - sourceHeight * scale) / 2 };
}

/**
 * A point of the source (its pixels) on the view (its pixels). `mirrored` flips
 * it left to right, as a mirror shows a face: the camera's image is not.
 */
export function toView(point: { x: number; y: number }, fit: Fit, viewWidth: number, mirrored: boolean) {
  const x = fit.offsetX + point.x * fit.scale;
  return { x: mirrored ? viewWidth - x : x, y: fit.offsetY + point.y * fit.scale };
}

/**
 * The other way, for the shader: where a point of the view (0..1, from the top
 * left) reads the source (0..1, from the top left), as `source = view * a + b`
 * on each axis. Returned as [ax, bx, ay, by].
 */
export function viewToSource(
  sourceWidth: number,
  sourceHeight: number,
  viewWidth: number,
  viewHeight: number,
  mirrored: boolean,
): [number, number, number, number] {
  const fit = coverFit(sourceWidth, sourceHeight, viewWidth, viewHeight);
  const ax = viewWidth / (fit.scale * sourceWidth);
  const bx = -fit.offsetX / (fit.scale * sourceWidth);
  const ay = viewHeight / (fit.scale * sourceHeight);
  const by = -fit.offsetY / (fit.scale * sourceHeight);
  // Mirrored, the view's left edge reads the source's right: u becomes 1 - u before the fit.
  return mirrored ? [-ax, ax + bx, ay, by] : [ax, bx, ay, by];
}

/* ------------------------------------------------------- the smoothing */

/**
 * The One Euro filter (Casiez, Roussel and Vogel, 2012): heavy smoothing while
 * a value is nearly still, so the light does not tremble with the model's
 * small errors, and little while it moves, so it keeps up with the body.
 * `minCutoff` (Hz) sets the stillness, `beta` how fast speed loosens it.
 */
export class OneEuro {
  private value: number | null = null;
  private speed = 0;
  private time = 0;

  constructor(
    private readonly minCutoff = 0.6,
    private readonly beta = 4,
    private readonly speedCutoff = 1,
  ) {}

  /** `seconds` is a clock that only goes forward. */
  filter(input: number, seconds: number): number {
    if (this.value === null) {
      this.value = input;
      this.speed = 0;
      this.time = seconds;
      return input;
    }
    const dt = seconds - this.time;
    if (dt <= 0) return this.value;
    this.time = seconds;
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.speed += alpha(this.speedCutoff) * ((input - this.value) / dt - this.speed);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.speed);
    this.value += alpha(cutoff) * (input - this.value);
    return this.value;
  }

  reset() {
    this.value = null;
  }
}

/* --------------------------------------------------------- the dissolve */

/**
 * How far the mirror has dissolved into the light: 0 is the camera's image as
 * it is, 1 the room gone and the person standing in space, their body still
 * seen (presence) and wrapped in the field of light. It begins after the
 * first breath and is complete by the sixth, so it follows the person's own
 * breaths whatever the rhythm.
 */
export const DISSOLVE_FROM = 1;
export const DISSOLVE_TO = 6;
/**
 * Coming back: in a timed session the room returns over its last breaths
 * (never quicker than RETURN_MIN seconds), so the session ends in the room.
 */
export const RETURN_BREATHS = 3;
export const RETURN_MIN = 15;
/** A session with no limit, or one ended early: the light's last breath (meditate.tsx), then the room returns. */
export const RETURN_AFTER = 3;
export const RETURN_SECONDS = 8;

export interface Journey {
  status: "idle" | "countIn" | "running" | "paused" | "done";
  /** Seconds of breathing so far (after the count-in). */
  breathing: number;
  /** Seconds in one breath at the current rhythm. */
  cycle: number;
  /** The session's length in seconds; 0 when it has no limit. */
  length: number;
  /** Seconds since the session ended. */
  ended: number;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function dissolveFor({ status, breathing, cycle, length, ended }: Journey): number {
  if (status === "idle") return 0;
  const breaths = cycle > 0 ? breathing / cycle : 0;
  let deep = smoothstep(DISSOLVE_FROM, DISSOLVE_TO, breaths);
  if (length > 0) deep *= smoothstep(0, Math.max(RETURN_BREATHS * cycle, RETURN_MIN), length - breathing);
  if (status !== "done") return deep;
  return deep * (1 - smoothstep(RETURN_AFTER, RETURN_AFTER + RETURN_SECONDS, ended));
}

/** A camera the person can choose: the browser's id and its name (empty when the browser gives none). */
export interface CameraOption {
  id: string;
  label: string;
}

/**
 * The cameras for the picker, from `enumerateDevices()`: video inputs only,
 * each once, without the "(046d:0825)" USB ids Chrome adds to the name.
 * Browsers give ids and names only once the camera has been allowed.
 */
export function cameraOptions(devices: readonly { kind: string; deviceId: string; label: string }[]): CameraOption[] {
  const seen = new Set<string>();
  const options: CameraOption[] = [];
  for (const device of devices) {
    if (device.kind !== "videoinput" || !device.deviceId || seen.has(device.deviceId)) continue;
    seen.add(device.deviceId);
    options.push({ id: device.deviceId, label: device.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "").trim() });
  }
  return options;
}

/* ------------------------------------------------------ the body of light */

/**
 * The body of light, tuned by the facilitator in the panel's "Cuerpo" tab
 * (mirror only). Like the guide's other settings they live in the address,
 * so a link or a saved setup carries them.
 */
export interface BodySettings {
  /** How much of the camera's image of the body stays when the room has gone. */
  keep: number;
  /** How far the smoke reaches from the body: 0 hugs it, 1 lets it drift well out. */
  reach: number;
  /** How thick and bright the smoke is. */
  density: number;
  /** The fuzzy fog the movement carries and leaves as a wake. */
  fog: number;
  /** The luminous veins inside the body, like light through water. */
  veins: number;
  /** The veins' grain: 0 broad and soft; 1 fine and bright. */
  detail: number;
  /** How much of the body's volume and the face's relief the light keeps, so it never goes flat. */
  depth: number;
  /** How fast it moves. */
  speed: number;
  /** The glow round the body. */
  aura: number;
  /** The line of light on the body's outline. */
  outline: number;
  /** How long the smoke lingers where the body was: 0 follows tightly, 1 leaves long wakes. */
  trail: number;
  /** How much the smoke curls of its own accord. */
  swirl: number;
  /** How strongly a movement pushes the smoke. */
  motion: number;
  /** How strongly the breath moves it: in towards the heart on the in-breath, out on the out-breath. */
  breath: number;
  /** The body of light's colours, one to four "#rrggbb": a gradient when there is more than one. */
  colors: string[];
  /** What the gradient runs along: how thick the smoke is, the body's height, or the distance from the heart. */
  gradient: BodyGradient;
  /** How fast the colours flow through the gradient; 0 holds them. */
  flow: number;
  /**
   * The aura's own colours (D-196): none follows the smoke's; one is a solid
   * colour; two to four a gradient from the body outwards.
   */
  auraColors: string[];
  /** The outline's own colours, as the aura's; a gradient runs from head to feet. */
  outlineColors: string[];
  /** The fog's texture. */
  fogTexture: FogTexture;
  /** The veins' texture. */
  veinTexture: VeinTexture;
  /** How the veins, the aura and the outline each lay their light over what is under them (D-197). */
  veinBlend: BlendMode;
  auraBlend: BlendMode;
  outlineBlend: BlendMode;
}

export const BODY_GRADIENTS = ["density", "height", "heart"] as const;
export type BodyGradient = (typeof BODY_GRADIENTS)[number];
export const MAX_BODY_COLORS = 4;
/**
 * The fog's textures (D-196): soft (as before), billowing clouds, a fine grain,
 * rising wisps; and the facilitator's own picture (D-198), kept in their
 * browser only: where there is none, it draws as soft.
 */
export const FOG_TEXTURES = ["soft", "clouds", "grain", "wisps", "custom"] as const;
export type FogTexture = (typeof FOG_TEXTURES)[number];
/**
 * The veins' textures (D-196): caustics (as before), fine threads, rings like
 * contour lines, plasma; and the facilitator's own picture (D-198), as the fog's.
 */
export const VEIN_TEXTURES = ["caustic", "threads", "rings", "plasma", "custom"] as const;
export type VeinTexture = (typeof VEIN_TEXTURES)[number];
/**
 * Blending modes (D-197), as in an image editor: screen (as before), add,
 * lighten, overlay (tints what is under it, so it shows over the smoke only),
 * difference and exclusion.
 */
export const BLEND_MODES = ["screen", "add", "lighten", "overlay", "difference", "exclusion"] as const;
export type BlendMode = (typeof BLEND_MODES)[number];

/**
 * What a link's body settings are written against (D-200): the starting look
 * before Cosmic. Frozen, because a link only carries what differs from it;
 * changing it would quietly change every address and saved setup already made.
 */
export const BODY_LINK_BASE: BodySettings = {
  keep: 0.03,
  reach: 0.4,
  density: 1,
  fog: 1,
  veins: 1,
  detail: 0.5,
  depth: 1,
  speed: 1,
  aura: 1,
  outline: 1,
  trail: 0.6,
  swirl: 1,
  motion: 1,
  breath: 1,
  flow: 0,
  colors: ["#8251ff"],
  gradient: "density",
  auraColors: [],
  outlineColors: [],
  fogTexture: "soft",
  veinTexture: "caustic",
  veinBlend: "screen",
  auraBlend: "screen",
  outlineBlend: "screen",
};

/**
 * The body the mirror opens with: the Cosmic preset (D-200). An address with
 * no body settings in it opens this; anything else is read against
 * `BODY_LINK_BASE`, so older links keep their look.
 */
export const BODY_DEFAULTS: BodySettings = {
  ...BODY_LINK_BASE,
  keep: 0,
  reach: 0.8,
  density: 1.55,
  fog: 0.7,
  veins: 0.1,
  detail: 0.85,
  depth: 0.6,
  speed: 0.1,
  aura: 0.15,
  outline: 0,
  trail: 1,
  swirl: 0,
  motion: 0.85,
  breath: 1.3,
  flow: 0.7,
  colors: ["#8251ff", "#1c4a5e", "#0c1740"],
};

export const BODY_RANGES = {
  keep: { min: 0, max: 0.6, step: 0.01 },
  reach: { min: 0, max: 1, step: 0.05 },
  density: { min: 0, max: 2, step: 0.05 },
  fog: { min: 0, max: 2, step: 0.05 },
  veins: { min: 0, max: 2, step: 0.05 },
  detail: { min: 0, max: 1, step: 0.05 },
  depth: { min: 0, max: 2, step: 0.05 },
  speed: { min: 0, max: 3, step: 0.05 },
  aura: { min: 0, max: 2, step: 0.05 },
  outline: { min: 0, max: 2, step: 0.05 },
  trail: { min: 0, max: 1, step: 0.05 },
  swirl: { min: 0, max: 2, step: 0.05 },
  motion: { min: 0, max: 2, step: 0.05 },
  breath: { min: 0, max: 2, step: 0.05 },
  flow: { min: 0, max: 1, step: 0.05 },
} as const;
export type BodyRangeKey = keyof typeof BODY_RANGES;
export const BODY_RANGE_KEYS = Object.keys(BODY_RANGES) as BodyRangeKey[];

/** Which dial sits in which block of the Cuerpo tab (D-198); the test checks each is there once. */
export const BODY_DIAL_GROUPS = {
  smoke: ["density", "reach", "flow"],
  fog: ["fog"],
  veins: ["veins", "detail"],
  aura: ["aura"],
  outline: ["outline"],
  motion: ["speed", "trail", "swirl", "motion", "breath"],
  body: ["keep", "depth"],
} as const satisfies Record<string, readonly BodyRangeKey[]>;

const BODY_PARAMS = { keep: "bk", reach: "br", density: "bd", fog: "bn", veins: "bv", detail: "bx", depth: "bp", speed: "bs", aura: "ba", outline: "bo", trail: "bt", swirl: "bw", motion: "bm", breath: "bb", flow: "bf" } as const satisfies Record<BodyRangeKey, string>;
const BODY_COLOR_PARAM = "bc";
const BODY_GRADIENT_PARAM = "bg";
const AURA_COLOR_PARAM = "bac";
const OUTLINE_COLOR_PARAM = "boc";
const FOG_TEXTURE_PARAM = "bnt";
const VEIN_TEXTURE_PARAM = "bvt";
const BLEND_PARAMS = { veinBlend: "bvb", auraBlend: "bab", outlineBlend: "bob" } as const;
const BLEND_KEYS = Object.keys(BLEND_PARAMS) as (keyof typeof BLEND_PARAMS)[];
const BODY_HEX = /^#[0-9a-f]{6}$/;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const BODY_PARAM_NAMES: readonly string[] = [
  ...Object.values(BODY_PARAMS),
  BODY_COLOR_PARAM,
  BODY_GRADIENT_PARAM,
  AURA_COLOR_PARAM,
  OUTLINE_COLOR_PARAM,
  FOG_TEXTURE_PARAM,
  VEIN_TEXTURE_PARAM,
  ...Object.values(BLEND_PARAMS),
];

/** What differs from `base`, as address parameters. */
function bodyDiff(body: BodySettings, base: BodySettings): [string, string][] {
  const out: [string, string][] = [];
  const hexes = (cs: string[]) => cs.map((c) => c.slice(1)).join("-");
  for (const key of BODY_RANGE_KEYS) if (body[key] !== base[key]) out.push([BODY_PARAMS[key], String(round3(body[key]))]);
  if (hexes(body.colors) !== hexes(base.colors)) out.push([BODY_COLOR_PARAM, hexes(body.colors)]);
  if (body.gradient !== base.gradient) out.push([BODY_GRADIENT_PARAM, body.gradient]);
  if (hexes(body.auraColors) !== hexes(base.auraColors)) out.push([AURA_COLOR_PARAM, hexes(body.auraColors)]);
  if (hexes(body.outlineColors) !== hexes(base.outlineColors)) out.push([OUTLINE_COLOR_PARAM, hexes(body.outlineColors)]);
  if (body.fogTexture !== base.fogTexture) out.push([FOG_TEXTURE_PARAM, body.fogTexture]);
  if (body.veinTexture !== base.veinTexture) out.push([VEIN_TEXTURE_PARAM, body.veinTexture]);
  for (const key of BLEND_KEYS) if (body[key] !== base[key]) out.push([BLEND_PARAMS[key], body[key]]);
  return out;
}

/**
 * Writes the body into `q` (D-200): nothing for the opening look (Cosmic);
 * otherwise what differs from `BODY_LINK_BASE`, as every link before it did.
 * A body equal to that base still writes one setting, so it is not read as Cosmic.
 */
export function bodyToSearch(body: BodySettings, q: URLSearchParams) {
  if (bodyDiff(body, BODY_DEFAULTS).length === 0) return;
  const diff = bodyDiff(body, BODY_LINK_BASE);
  if (diff.length === 0) diff.push([BODY_PARAMS.keep, String(round3(body.keep))]);
  for (const [name, value] of diff) q.set(name, value);
}

/** "8251ff-ff6ad5": up to four colours; anything that is not one is left out. */
function colorsFrom(raw: string | null): string[] {
  return (raw ?? "")
    .split("-")
    .map((c) => `#${c}`.toLowerCase())
    .filter((c) => BODY_HEX.test(c))
    .slice(0, MAX_BODY_COLORS);
}

/**
 * Reads what `bodyToSearch` wrote. No body settings at all: the opening look.
 * Otherwise anything missing is `BODY_LINK_BASE`'s, and anything out of range
 * is held to the range or left at that base.
 */
export function parseBody(q: URLSearchParams): BodySettings {
  if (!BODY_PARAM_NAMES.some((name) => q.has(name))) {
    return { ...BODY_DEFAULTS, colors: [...BODY_DEFAULTS.colors], auraColors: [...BODY_DEFAULTS.auraColors], outlineColors: [...BODY_DEFAULTS.outlineColors] };
  }
  const base = BODY_LINK_BASE;
  const body: BodySettings = { ...base, colors: [...base.colors], auraColors: [], outlineColors: [] };
  for (const key of BODY_RANGE_KEYS) {
    const raw = q.get(BODY_PARAMS[key]);
    const v = raw === null ? NaN : Number(raw);
    if (Number.isFinite(v)) body[key] = round3(Math.min(BODY_RANGES[key].max, Math.max(BODY_RANGES[key].min, v)));
  }
  // One colour ("bc=8251ff", as links made before gradients) or up to four joined by "-".
  const colors = colorsFrom(q.get(BODY_COLOR_PARAM));
  if (colors.length) body.colors = colors;
  const gradient = q.get(BODY_GRADIENT_PARAM);
  if ((BODY_GRADIENTS as readonly string[]).includes(gradient ?? "")) body.gradient = gradient as BodyGradient;
  body.auraColors = colorsFrom(q.get(AURA_COLOR_PARAM));
  body.outlineColors = colorsFrom(q.get(OUTLINE_COLOR_PARAM));
  const fog = q.get(FOG_TEXTURE_PARAM);
  if ((FOG_TEXTURES as readonly string[]).includes(fog ?? "")) body.fogTexture = fog as FogTexture;
  const vein = q.get(VEIN_TEXTURE_PARAM);
  if ((VEIN_TEXTURES as readonly string[]).includes(vein ?? "")) body.veinTexture = vein as VeinTexture;
  for (const key of BLEND_KEYS) {
    const mode = q.get(BLEND_PARAMS[key]);
    if ((BLEND_MODES as readonly string[]).includes(mode ?? "")) body[key] = mode as BlendMode;
  }
  return body;
}

/**
 * Body presets (D-198): looks for the body of light, offered in the panel's
 * Cuerpo tab as the Avanzado tab offers its looks. Each is the address of a
 * setup the founder saved; choosing one sets the body only, and with `light`
 * also the light's colours (palette and custom colours) it was made with.
 * The rest of the session (breathing, music, guidance) is left as it is.
 */
export interface BodyPreset {
  name: string;
  search: string;
  light?: boolean;
}
// The founder's saved setups of 2026-12-20, cut to their body settings (and
// Warm Pulse's light colours), so the rest of a session is never touched.
export const BODY_PRESETS: readonly BodyPreset[] = [
  {
    name: "Cosmic",
    search: "?bk=0&br=0.8&bd=1.55&bn=0.7&bv=0.1&bx=0.85&bp=0.6&bs=0.1&ba=0.15&bo=0&bt=1&bw=0&bm=0.85&bb=1.3&bf=0.7&bc=8251ff-1c4a5e-0c1740",
  },
  {
    name: "Spirit",
    search:
      "?bk=0&br=0.45&bd=1.55&bn=1.85&bv=0.1&bx=0.75&bp=0.3&bs=0.1&ba=0&bo=0.15&bt=0.75&bw=0.3&bm=0.85&bb=1.5&bf=0.8&bc=051957-ccd6ff&bg=heart&bac=482268&bnt=grain&bvt=threads",
  },
  {
    name: "Field",
    search:
      "?bk=0&br=1&bd=2&bn=0&bv=0.95&bx=0&bp=0.95&bs=0.1&ba=2&bo=0.35&bt=0.75&bw=0.3&bm=0.5&bb=1.25&bf=0.8&bc=584b8b-483371&bg=heart&bac=7503d3&boc=054ca8&bvb=difference&bab=overlay&bob=add",
  },
  {
    name: "Heart Pulse",
    search:
      "?bk=0&br=0.9&bd=1.3&bn=1.7&bv=0.05&bx=0.85&bp=0.65&bs=0.05&ba=0.2&bo=0&bt=1&bw=0&bm=0.95&bb=1.4&bf=1&bc=000000-636b83-000000&bg=heart&bac=000000-5a328b-2b0a80&bnt=grain",
  },
  {
    name: "Warm Pulse",
    search:
      "?bk=0&br=0.9&bd=1.3&bn=1.7&bv=0.05&bx=0.85&bp=0.65&bs=0.05&ba=0.2&bo=0&bt=1&bw=0&bm=0.95&bb=1.4&bf=1&bc=000000-493240-000000&bg=heart&bac=000000-5a328b-2b0a80&bnt=grain&pal=custom&cl=f9ba71&ca=ff8c60&cb=c454a0",
    light: true,
  },
];

/* ------------------------------------------------------------ the head */

/** Face points that set the head's pose: the outer corners of the eyes, the top of the forehead, the chin. */
export const FACE_RIGHT_EYE = 33;
export const FACE_LEFT_EYE = 263;
export const FACE_TOP = 10;
export const FACE_CHIN = 152;

/**
 * Where the head is and which way it faces (D-190), from four of the face
 * landmarker's points. Only this is used: no mesh is drawn, so nothing can
 * show an edge on the face.
 */
export interface HeadPose {
  /** Halfway between forehead and chin, in 0..1 of the image (y down). */
  x: number;
  y: number;
  /** The distance between the outer corners of the eyes, in heights of the image. */
  unit: number;
  /**
   * The head's axes in the image's (x right, y down, z away from the camera,
   * all in heights of the image): across from one eye to the other, down from
   * forehead to chin, and into the head. Nine numbers, axis after axis.
   */
  axes: number[];
}

/** Points come as MediaPipe gives them: x and y in 0..1 of the image, z depth on x's scale. */
export function headPose(points: readonly { x: number; y: number; z: number }[], aspect: number): HeadPose | null {
  const at = (i: number) => {
    const p = points[i];
    return p ? [p.x * aspect, p.y, p.z * aspect] : null;
  };
  const right = at(FACE_RIGHT_EYE);
  const left = at(FACE_LEFT_EYE);
  const top = at(FACE_TOP);
  const chin = at(FACE_CHIN);
  if (!right || !left || !top || !chin) return null;
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const across = sub(left, right);
  const unit = Math.hypot(across[0], across[1], across[2]);
  if (unit < 1e-6) return null;
  const x = across.map((v) => v / unit);
  const down = sub(chin, top);
  const square = down.map((v, i) => v - x[i] * dot(down, x));
  const length = Math.hypot(square[0], square[1], square[2]);
  if (length < 1e-6) return null;
  const y = square.map((v) => v / length);
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { x: (top[0] + chin[0]) / 2 / aspect, y: (top[1] + chin[1]) / 2, unit, axes: [...x, ...y, ...z] };
}

/**
 * The turn that takes a point seen in the view back into the head's own axes,
 * for the shader (a mat3, column after column). The view is the image
 * mirrored when `mirrored`, so across is flipped on both sides of the turn.
 * A head facing the camera squarely gives no turn at all.
 */
export function headTurn(pose: HeadPose, mirrored: boolean): number[] {
  const flip = mirrored ? -1 : 1;
  // The head's axes as columns of R (head to image); in the view, R' = M R M with M flipping x.
  const r = (row: number, col: number) => pose.axes[col * 3 + row] * (row === 0 ? flip : 1) * (col === 0 ? flip : 1);
  // The way back is R' transposed; column-major, its column c is R' row c.
  const out: number[] = [];
  for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) out.push(r(c, k));
  return out;
}
