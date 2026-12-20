import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { MIRROR_COPY } from "@/content/mirror";
import { PUBLIC_LOCALES } from "@/domain/locale";
import {
  BODY_DEFAULTS,
  BODY_RANGES,
  cameraOptions,
  coverFit,
  dissolveFor,
  DISSOLVE_FROM,
  DISSOLVE_TO,
  framingOf,
  HEART_DROP,
  heartFrom,
  LEFT_SHOULDER,
  OneEuro,
  RETURN_AFTER,
  RETURN_BREATHS,
  RETURN_MIN,
  RETURN_SECONDS,
  RIGHT_SHOULDER,
  toView,
  viewToSource,
  type BodyPoint,
  type Journey,
} from "@/domain/mirror";
import { MIRROR_PATH, MIRROR_RETURN } from "@/domain/navigation";
import { ENGINE_NOTE, MEDIAPIPE_WASM, POSE_MODEL, SEGMENTER_MODEL } from "@/components/meditate/mirror/camera";
import { DEFAULT_SETTINGS, parseSettings, toSearch } from "@/domain/breathing";
import { GET as switchLanguage } from "@/app/(public)/clearlight/idioma/[locale]/route";

/** A pose with only the two shoulders set, in a frame's 0..1 coordinates. */
function shoulders(left: BodyPoint, right: BodyPoint): BodyPoint[] {
  const points: BodyPoint[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
  points[LEFT_SHOULDER] = left;
  points[RIGHT_SHOULDER] = right;
  return points;
}

describe("the breathing mirror (D-177)", () => {
  it("puts the heart below the middle of the shoulders, in real proportions", () => {
    // Facing the camera, the person's left shoulder is on the image's right.
    const heart = heartFrom(shoulders({ x: 0.6, y: 0.5, visibility: 0.9 }, { x: 0.4, y: 0.5, visibility: 0.9 }), 1000, 500);
    expect(heart).not.toBeNull();
    expect(heart!.span).toBeCloseTo(200);
    expect(heart!.x).toBeCloseTo(500);
    expect(heart!.y).toBeCloseTo(250 + HEART_DROP * 200);
  });

  it("carries the heart with a tilt, and always down the body", () => {
    // Shoulders tilted 45°: the heart moves off the vertical, at right angles to them.
    const tilted = heartFrom(shoulders({ x: 0.6, y: 0.4, visibility: 1 }, { x: 0.4, y: 0.6, visibility: 1 }), 100, 100)!;
    expect(tilted.x).toBeGreaterThan(50);
    expect(tilted.y).toBeGreaterThan(50);
    expect(Math.hypot(tilted.x - 50, tilted.y - 50)).toBeCloseTo(HEART_DROP * tilted.span);
    // Turned away (shoulders swapped), the heart still falls below them, not above.
    const away = heartFrom(shoulders({ x: 0.4, y: 0.5, visibility: 1 }, { x: 0.6, y: 0.5, visibility: 1 }), 100, 100)!;
    expect(away.y).toBeGreaterThan(50);
  });

  it("finds no heart when a shoulder cannot be seen", () => {
    expect(heartFrom(shoulders({ x: 0.6, y: 0.5, visibility: 0.2 }, { x: 0.4, y: 0.5, visibility: 0.9 }), 100, 100)).toBeNull();
    expect(heartFrom([], 100, 100)).toBeNull();
    expect(heartFrom(shoulders({ x: 0.5, y: 0.5, visibility: 1 }, { x: 0.5, y: 0.5, visibility: 1 }), 100, 100)).toBeNull();
  });

  it("asks the person to come into view, or to step back", () => {
    expect(framingOf(null, 640)).toBe("none");
    expect(framingOf({ x: 320, y: 240, span: 200 }, 640)).toBe("ok");
    expect(framingOf({ x: 320, y: 240, span: 500 }, 640)).toBe("close");
  });

  it("maps the camera's image onto a screen of another shape, mirrored", () => {
    // A 16:9 camera on a tall phone screen: enlarged to the height, the sides cut.
    const fit = coverFit(1280, 720, 400, 800);
    expect(fit.scale).toBeCloseTo(800 / 720);
    expect(fit.offsetY).toBeCloseTo(0);
    expect(fit.offsetX).toBeCloseTo((400 - 1280 * fit.scale) / 2);
    const centre = toView({ x: 640, y: 360 }, fit, 400, true);
    expect(centre.x).toBeCloseTo(200);
    expect(centre.y).toBeCloseTo(400);
    // Left of the image's centre is right of the screen's.
    expect(toView({ x: 600, y: 360 }, fit, 400, true).x).toBeGreaterThan(200);
    expect(toView({ x: 600, y: 360 }, fit, 400, false).x).toBeLessThan(200);
  });

  it("reads the image back from the screen as the shader does, the same both ways", () => {
    for (const mirrored of [true, false]) {
      const [ax, bx, ay, by] = viewToSource(1280, 720, 400, 800, mirrored);
      const fit = coverFit(1280, 720, 400, 800);
      for (const point of [{ x: 640, y: 360 }, { x: 500, y: 100 }, { x: 760, y: 700 }]) {
        const onScreen = toView(point, fit, 400, mirrored);
        const u = (onScreen.x / 400) * ax + bx;
        const v = (onScreen.y / 800) * ay + by;
        expect(u * 1280).toBeCloseTo(point.x);
        expect(v * 720).toBeCloseTo(point.y);
      }
    }
  });

  it("holds the light still through small errors and follows a real movement", () => {
    const jitter = new OneEuro();
    let out = 0;
    // In screen heights: the model's tremble is a few thousandths, a movement a screen a second.
    for (let i = 0; i <= 60; i++) out = jitter.filter(0.5 + (i % 2 ? 0.006 : -0.006), i / 30);
    expect(Math.abs(out - 0.5)).toBeLessThan(0.002);

    const moving = new OneEuro();
    for (let i = 0; i <= 30; i++) out = moving.filter(i / 30, i / 30);
    expect(out).toBeGreaterThan(0.85);
    expect(out).toBeLessThanOrEqual(1);
  });

  it("dissolves the mirror between the first and the sixth breath, and brings it back at the end", () => {
    const at = (status: Journey["status"], breaths: number, ended = 0) => dissolveFor({ status, breathing: breaths * 10, cycle: 10, length: 0, ended });
    expect(at("idle", 20)).toBe(0);
    expect(at("countIn", 0)).toBe(0);
    expect(at("running", DISSOLVE_FROM)).toBe(0);
    expect(at("running", (DISSOLVE_FROM + DISSOLVE_TO) / 2)).toBeCloseTo(0.5);
    expect(at("running", DISSOLVE_TO)).toBe(1);
    expect(at("paused", 8)).toBe(1);
    // A slower rhythm takes longer in seconds, the same in breaths.
    expect(dissolveFor({ status: "running", breathing: 60, cycle: 20, length: 0, ended: 0 })).toBeCloseTo(at("running", 3));
    // With no limit, the room comes back after the session ends.
    expect(at("done", 8, RETURN_AFTER)).toBe(1);
    expect(at("done", 8, RETURN_AFTER + RETURN_SECONDS)).toBe(0);
    expect(at("done", 2, 0)).toBeCloseTo(at("running", 2));
  });

  it("brings the room back over a timed session's last breaths, so it ends in the room", () => {
    // Five minutes at 10 s a breath: the return takes the last three breaths.
    const at = (seconds: number, status: Journey["status"] = "running") => dissolveFor({ status, breathing: seconds, cycle: 10, length: 300, ended: 0 });
    expect(at(300 - RETURN_BREATHS * 10)).toBe(1);
    expect(at(300 - (RETURN_BREATHS * 10) / 2)).toBeCloseTo(0.5);
    expect(at(300)).toBe(0);
    expect(at(304, "done")).toBe(0);
    // A quick rhythm still takes RETURN_MIN seconds to come back.
    expect(dissolveFor({ status: "running", breathing: 300 - RETURN_MIN, cycle: 2, length: 300, ended: 0 })).toBe(1);
    expect(dissolveFor({ status: "running", breathing: 300 - RETURN_MIN / 2, cycle: 2, length: 300, ended: 0 })).toBeCloseTo(0.5);
  });

  it("has every word in every language", () => {
    const keys = (o: object): string[] =>
      Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v).map((s) => `${k}.${s}`) : [k])).sort();
    const spanish = keys(MIRROR_COPY.es);
    for (const locale of PUBLIC_LOCALES) {
      expect(keys(MIRROR_COPY[locale])).toEqual(spanish);
      for (const text of Object.values(MIRROR_COPY[locale].camera)) expect(text.trim()).not.toBe("");
    }
  });

  it("serves both models from this site, and the runtime is copied there before dev and build", () => {
    expect(existsSync(join(process.cwd(), "public", POSE_MODEL))).toBe(true);
    expect(existsSync(join(process.cwd(), "public", SEGMENTER_MODEL))).toBe(true);
    expect(MEDIAPIPE_WASM.startsWith("/")).toBe(true);
    const scripts = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")).scripts;
    expect(scripts.predev).toContain("copy-mediapipe");
    expect(scripts.prebuild).toContain("copy-mediapipe");
  });

  it("uses the release of the pose library without the usage logger", () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.dependencies["@mediapipe/tasks-vision"]).toBe("0.10.34");
    const bundle = readFileSync(join(process.cwd(), "node_modules/@mediapipe/tasks-vision/vision_bundle.mjs"), "utf8");
    // Later releases post usage statistics here once a minute, with no way to turn it off.
    expect(bundle.includes("odml.pa.googleapis.com")).toBe(false);
  });

  it("lets the page connect to this site only, and ask for nothing but the camera", async () => {
    const rules = await nextConfig.headers!();
    const page = rules.find((r) => r.source === MIRROR_PATH);
    const header = (key: string) => page?.headers.find((h) => h.key === key)?.value;
    expect(header("Content-Security-Policy")).toBe("connect-src 'self'");
    expect(header("Permissions-Policy")).toContain("camera=(self)");
    expect(header("Permissions-Policy")).toContain("microphone=()");
  });

  it("returns to the mirror after a language change", async () => {
    const res = await switchLanguage(new NextRequest(`https://example.test/clearlight/idioma/gl?desde=${MIRROR_RETURN}`), {
      params: Promise.resolve({ locale: "gl" }),
    });
    expect(new URL(res.headers.get("location")!).pathname).toBe(MIRROR_PATH);
  });

  it("lists each camera once, by name, for the picker", () => {
    const options = cameraOptions([
      { kind: "audioinput", deviceId: "mic", label: "Microphone" },
      { kind: "videoinput", deviceId: "built-in", label: "Integrated Camera (04f2:b6dd)" },
      { kind: "videoinput", deviceId: "built-in", label: "Integrated Camera (04f2:b6dd)" },
      { kind: "videoinput", deviceId: "obs", label: "OBS Virtual Camera" },
      { kind: "videoinput", deviceId: "", label: "" },
      { kind: "videoinput", deviceId: "usb", label: "" },
    ]);
    expect(options).toEqual([
      { id: "built-in", label: "Integrated Camera" },
      { id: "obs", label: "OBS Virtual Camera" },
      { id: "usb", label: "" },
    ]);
  });

  it("carries the body of light in the address, and keeps a plain address plain", () => {
    expect(toSearch(DEFAULT_SETTINGS)).toBe("");
    const tuned = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, keep: 0.1, reach: 0.25, speed: 0.5, color: "#a050ff" } };
    const search = toSearch(tuned);
    expect(search).toContain("bk=0.1");
    expect(search).toContain("bc=a050ff");
    expect(parseSettings(new URLSearchParams(search)).body).toEqual(tuned.body);
    // Out of range or nonsense falls back, or is held to the range.
    const odd = parseSettings(new URLSearchParams("br=7&bd=abc&bc=zzzzzz"));
    expect(odd.body.reach).toBe(BODY_RANGES.reach.max);
    expect(odd.body.density).toBe(BODY_DEFAULTS.density);
    expect(odd.body.color).toBe(BODY_DEFAULTS.color);
  });

  it("drops only MediaPipe's status notes, never a real error", () => {
    expect(ENGINE_NOTE.test("INFO: Created TensorFlow Lite XNNPACK delegate for CPU.")).toBe(true);
    expect(ENGINE_NOTE.test("W0000 00:00:1765981234.123 landmark_projection_calculator.cc:186] Using NORM_RECT without IMAGE_DIMENSIONS")).toBe(true);
    expect(ENGINE_NOTE.test("E0000 00:00:1765981234.123 graph.cc:42] Failed")).toBe(false);
    expect(ENGINE_NOTE.test("TypeError: something broke")).toBe(false);
  });
});
