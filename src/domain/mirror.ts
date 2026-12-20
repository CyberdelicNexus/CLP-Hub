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
  /** The smoke's grain: 0 broad, soft volumes; 1 fine wisps. */
  detail: number;
  /** How fast it moves. */
  speed: number;
  /** The glow round the body. */
  aura: number;
  /** The line of light on the body's outline. */
  outline: number;
  /** The colour of the whole body of light, "#rrggbb". */
  color: string;
}

export const BODY_DEFAULTS: BodySettings = {
  keep: 0.03,
  reach: 0.4,
  density: 1,
  detail: 0.5,
  speed: 1,
  aura: 1,
  outline: 1,
  color: "#8251ff",
};

export const BODY_RANGES = {
  keep: { min: 0, max: 0.6, step: 0.01 },
  reach: { min: 0, max: 1, step: 0.05 },
  density: { min: 0, max: 2, step: 0.05 },
  detail: { min: 0, max: 1, step: 0.05 },
  speed: { min: 0, max: 3, step: 0.05 },
  aura: { min: 0, max: 2, step: 0.05 },
  outline: { min: 0, max: 2, step: 0.05 },
} as const;
export type BodyRangeKey = keyof typeof BODY_RANGES;
export const BODY_RANGE_KEYS = Object.keys(BODY_RANGES) as BodyRangeKey[];

const BODY_PARAMS = { keep: "bk", reach: "br", density: "bd", detail: "bx", speed: "bs", aura: "ba", outline: "bo" } as const satisfies Record<BodyRangeKey, string>;
const BODY_COLOR_PARAM = "bc";
const BODY_HEX = /^#[0-9a-f]{6}$/;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Writes what differs from the defaults into `q`. */
export function bodyToSearch(body: BodySettings, q: URLSearchParams) {
  for (const key of BODY_RANGE_KEYS) {
    if (body[key] !== BODY_DEFAULTS[key]) q.set(BODY_PARAMS[key], String(round3(body[key])));
  }
  if (body.color !== BODY_DEFAULTS.color) q.set(BODY_COLOR_PARAM, body.color.slice(1));
}

/** Reads what `bodyToSearch` wrote; anything missing or out of range is the default. */
export function parseBody(q: URLSearchParams): BodySettings {
  const body = { ...BODY_DEFAULTS };
  for (const key of BODY_RANGE_KEYS) {
    const raw = q.get(BODY_PARAMS[key]);
    const v = raw === null ? NaN : Number(raw);
    if (Number.isFinite(v)) body[key] = round3(Math.min(BODY_RANGES[key].max, Math.max(BODY_RANGES[key].min, v)));
  }
  const hex = `#${q.get(BODY_COLOR_PARAM) ?? ""}`.toLowerCase();
  if (BODY_HEX.test(hex)) body.color = hex;
  return body;
}
