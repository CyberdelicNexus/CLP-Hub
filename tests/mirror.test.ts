import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { MIRROR_COPY } from "@/content/mirror";
import {
  bytesOf,
  LOCAL_SOURCE,
  MEDIAPIPE_VERSION,
  MIRROR_FILES,
  mirrorConnectSrc,
  mirrorSources,
} from "@/domain/mirror-assets";
import { PUBLIC_LOCALES } from "@/domain/locale";
import {
  BODY_DEFAULTS,
  BODY_LINK_BASE,
  BODY_DIAL_GROUPS,
  BODY_PRESETS,
  BODY_RANGE_KEYS,
  BODY_RANGES,
  cameraOptions,
  FACE_CHIN,
  FACE_LEFT_EYE,
  FACE_RIGHT_EYE,
  FACE_TOP,
  headPose,
  headTurn,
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
import { FLOW_FRAG, PICTURE_FRAG, SMOKE_FRAG } from "@/components/meditate/mirror/shaders";
import { MIRROR_PATH, MIRROR_RETURN } from "@/domain/navigation";
import { ENGINE_NOTE, FACE_MODEL, MEDIAPIPE_WASM, POSE_MODEL, SEGMENTER_MODEL } from "@/components/meditate/mirror/camera";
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

  it("knows the size of every file the mirror downloads, to show how far it has come (D-194)", () => {
    for (const file of MIRROR_FILES) expect(statSync(join(process.cwd(), file.local)).size).toBe(file.bytes);
    expect(bytesOf("https://x.supabase.co/storage/v1/object/public/mirror-models/mediapipe-0.10.34/pose_landmarker_lite.task")).toBe(5777746);
    expect(bytesOf(`${POSE_MODEL}`)).toBe(5777746);
    expect(bytesOf("/somewhere/else.bin")).toBe(0);
    for (const locale of PUBLIC_LOCALES) expect(MIRROR_COPY[locale].camera.loading).toContain("{n}");
  });

  it("takes the models from the project's Storage first and this site after it, never elsewhere (D-195)", () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.dependencies["@mediapipe/tasks-vision"]).toBe(MEDIAPIPE_VERSION);
    const [remote, local] = mirrorSources("https://abc.supabase.co");
    expect(remote.models).toBe(`https://abc.supabase.co/storage/v1/object/public/mirror-models/mediapipe-${MEDIAPIPE_VERSION}`);
    expect(remote.wasm).toBe(remote.models);
    expect(local).toEqual(LOCAL_SOURCE);
    // No address, or one that is not https: this site only.
    expect(mirrorSources("")).toEqual([LOCAL_SOURCE]);
    expect(mirrorSources("http://abc.supabase.co")).toEqual([LOCAL_SOURCE]);
    expect(mirrorConnectSrc("https://abc.supabase.co/")).toBe("connect-src 'self' https://abc.supabase.co");
    expect(mirrorConnectSrc("")).toBe("connect-src 'self'");
  });

  it("serves the models from this site, and the runtime is copied there before dev and build", () => {
    expect(existsSync(join(process.cwd(), "public", POSE_MODEL))).toBe(true);
    expect(existsSync(join(process.cwd(), "public", FACE_MODEL))).toBe(true);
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
    expect(header("Content-Security-Policy")).toBe(mirrorConnectSrc(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""));
    expect(header("Permissions-Policy")).toContain("camera=(self)");
    expect(header("Permissions-Policy")).toContain("microphone=()");
  });

  it("sends the mirror's first address on to its own (D-193)", async () => {
    const rules = await nextConfig.redirects!();
    expect(MIRROR_PATH).toBe("/meditate/mirror");
    expect(rules).toContainEqual({ source: "/meditate/espejo", destination: MIRROR_PATH, permanent: false });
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
    const tuned = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, keep: 0.1, reach: 0.25, speed: 0.5, colors: ["#a050ff"] } };
    const search = toSearch(tuned);
    expect(search).toContain("bk=0.1");
    expect(search).toContain("bc=a050ff");
    expect(parseSettings(new URLSearchParams(search)).body).toEqual(tuned.body);
    // Out of range or nonsense falls back, or is held to the range.
    const odd = parseSettings(new URLSearchParams("br=7&bd=abc&bc=zzzzzz"));
    expect(odd.body.reach).toBe(BODY_RANGES.reach.max);
    // Read against the base every link is written against (D-200).
    expect(odd.body.density).toBe(BODY_LINK_BASE.density);
    expect(odd.body.colors).toEqual(BODY_LINK_BASE.colors);
  });

  it("carries a gradient of up to four colours, and still reads the one-colour links made before", () => {
    const tuned = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, colors: ["#8251ff", "#ff6ad5", "#4fd8ff"], gradient: "heart" as const, flow: 0.5 } };
    const search = toSearch(tuned);
    expect(search).toContain("bc=8251ff-ff6ad5-4fd8ff");
    expect(search).toContain("bg=heart");
    expect(parseSettings(new URLSearchParams(search)).body).toEqual(tuned.body);
    expect(parseSettings(new URLSearchParams("bc=a050ff")).body.colors).toEqual(["#a050ff"]);
    // Bad stops are dropped, a fifth is let go, an unknown gradient is the default.
    const odd = parseSettings(new URLSearchParams("bc=111111-zz-222222-333333-444444-555555&bg=sideways")).body;
    expect(odd.colors).toEqual(["#111111", "#222222", "#333333", "#444444"]);
    expect(odd.gradient).toBe(BODY_DEFAULTS.gradient);
  });

  it("carries the aura's and the outline's own colours and the textures, and old links keep following the smoke (D-196)", () => {
    const tuned = {
      ...DEFAULT_SETTINGS,
      body: { ...BODY_DEFAULTS, auraColors: ["#ffc65c"], outlineColors: ["#4fd8ff", "#ff6ad5"], fogTexture: "wisps" as const, veinTexture: "rings" as const },
    };
    const search = toSearch(tuned);
    expect(search).toContain("bac=ffc65c");
    expect(search).toContain("boc=4fd8ff-ff6ad5");
    expect(search).toContain("bnt=wisps");
    expect(search).toContain("bvt=rings");
    expect(parseSettings(new URLSearchParams(search)).body).toEqual(tuned.body);
    // A link from before: follows the smoke, the textures as they were; unknown textures are the default.
    const old = parseSettings(new URLSearchParams("bc=a050ff&bnt=lava&bvt=")).body;
    expect(old.auraColors).toEqual([]);
    expect(old.outlineColors).toEqual([]);
    expect(old.fogTexture).toBe("soft");
    expect(old.veinTexture).toBe("caustic");
    expect(toSearch(DEFAULT_SETTINGS)).not.toMatch(/bac|boc|bnt|bvt/);
  });

  it("carries a blending mode for the veins, the aura and the outline, screen unless asked (D-197)", () => {
    const tuned = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, veinBlend: "difference" as const, auraBlend: "add" as const, outlineBlend: "overlay" as const } };
    const search = toSearch(tuned);
    expect(search).toContain("bvb=difference");
    expect(search).toContain("bab=add");
    expect(search).toContain("bob=overlay");
    expect(parseSettings(new URLSearchParams(search)).body).toEqual(tuned.body);
    const odd = parseSettings(new URLSearchParams("bvb=multiply&bab=")).body;
    expect([odd.veinBlend, odd.auraBlend, odd.outlineBlend]).toEqual(["screen", "screen", "screen"]);
  });

  it("puts every dial of the Cuerpo tab in exactly one block (D-198)", () => {
    const placed = Object.values(BODY_DIAL_GROUPS).flat();
    expect([...placed].sort()).toEqual([...BODY_RANGE_KEYS].sort());
  });

  it("keeps each body preset readable, with a body that differs from the defaults (D-198)", () => {
    for (const preset of BODY_PRESETS) {
      expect(preset.name.trim()).not.toBe("");
      const body = parseSettings(new URLSearchParams(preset.search)).body;
      expect(body).not.toEqual(BODY_LINK_BASE);
    }
    const bodies = BODY_PRESETS.map((p) => JSON.stringify(parseSettings(new URLSearchParams(p.search)).body));
    expect(new Set(bodies).size).toBe(BODY_PRESETS.length);
    expect(new Set(BODY_PRESETS.map((p) => p.name)).size).toBe(BODY_PRESETS.length);
  });

  it("ships the founder's five body presets, Warm Pulse with its light (D-198)", () => {
    expect(BODY_PRESETS.map((p) => p.name)).toEqual(["Cosmic", "Spirit", "Field", "Heart Pulse", "Warm Pulse"]);
    for (const preset of BODY_PRESETS) {
      const q = new URLSearchParams(preset.search);
      // Body settings only, so choosing one leaves the breathing, music and words alone.
      const outside = [...q.keys()].filter((k) => !k.startsWith("b") && !(preset.light && ["pal", "cl", "ca", "cb"].includes(k)));
      expect(outside, preset.name).toEqual([]);
    }
    const warm = BODY_PRESETS.find((p) => p.name === "Warm Pulse")!;
    expect(warm.light).toBe(true);
    const lit = parseSettings(new URLSearchParams(warm.search));
    expect(lit.palette).toBe("custom");
    expect(lit.colors).toEqual({ light: "#f9ba71", a: "#ff8c60", b: "#c454a0" });
  });

  it("opens as Cosmic, and every older link keeps its look (D-200)", () => {
    const cosmic = BODY_PRESETS.find((p) => p.name === "Cosmic")!;
    expect(parseSettings(new URLSearchParams(cosmic.search)).body).toEqual(BODY_DEFAULTS);
    expect(DEFAULT_SETTINGS.body).toEqual(BODY_DEFAULTS);
    // A plain address is Cosmic, and Cosmic writes nothing.
    expect(parseSettings(new URLSearchParams("m=3")).body).toEqual(BODY_DEFAULTS);
    expect(toSearch({ ...DEFAULT_SETTINGS, minutes: 3 })).toBe("?m=3");
    // A link made before reads what it left out from the old start, as it always did.
    const old = parseSettings(new URLSearchParams("bd=1.5&bx=0.85&bs=0.4")).body;
    expect(old).toEqual({ ...BODY_LINK_BASE, density: 1.5, detail: 0.85, speed: 0.4 });
    // The old start itself still has an address of its own, not read as Cosmic.
    const back = parseSettings(new URLSearchParams(toSearch({ ...DEFAULT_SETTINGS, body: BODY_LINK_BASE })));
    expect(back.body).toEqual(BODY_LINK_BASE);
    // Cosmic with one dial moved goes and comes back whole.
    const moved = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, aura: 1.2 } };
    expect(parseSettings(new URLSearchParams(toSearch(moved))).body).toEqual(moved.body);
  });

  it("carries the living smoke's dials too, each under its own name", () => {
    const tuned = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, trail: 0.9, swirl: 1.5, motion: 0.25, breath: 2 } };
    const search = toSearch(tuned);
    expect(search).toContain("bt=0.9");
    expect(parseSettings(new URLSearchParams(search)).body).toEqual(tuned.body);
    // Every dial moved at once comes back whole, so no two share a name in the address.
    const all = Object.fromEntries(BODY_RANGE_KEYS.map((k) => [k, BODY_RANGES[k].max]));
    const everything = { ...DEFAULT_SETTINGS, body: { ...BODY_DEFAULTS, ...all } };
    expect(parseSettings(new URLSearchParams(toSearch(everything))).body).toEqual(everything.body);
  });

  it("finds the head's place, size and turn from four face points", () => {
    // A face square to the camera: eyes' corners 0.2 apart, forehead to chin 0.4 down.
    const points = Array.from({ length: 300 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    points[FACE_RIGHT_EYE] = { x: 0.4, y: 0.4, z: 0 };
    points[FACE_LEFT_EYE] = { x: 0.6, y: 0.4, z: 0 };
    points[FACE_TOP] = { x: 0.5, y: 0.3, z: 0 };
    points[FACE_CHIN] = { x: 0.5, y: 0.7, z: 0 };
    const pose = headPose(points, 1)!;
    expect(pose.unit).toBeCloseTo(0.2);
    expect([pose.x, pose.y]).toEqual([0.5, 0.5]);
    // Facing the camera squarely: no turn, mirrored or not.
    const round = (m: number[]) => m.map((v) => Math.round(v * 1000) / 1000 + 0);
    expect(round(headTurn(pose, false))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(round(headTurn(pose, true))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    // In a wide image the centre stays where it is.
    const wide = headPose(points, 16 / 9)!;
    expect(wide.x).toBeCloseTo(0.5);
    expect(wide.unit).toBeCloseTo(0.2 * (16 / 9));
    expect(headPose([], 1)).toBeNull();
  });

  it("turns with the head, the right way round in the mirror", () => {
    // The head turned: its left eye's corner nearer the camera than its right.
    const points = Array.from({ length: 300 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
    points[FACE_RIGHT_EYE] = { x: 0.42, y: 0.4, z: 0.04 };
    points[FACE_LEFT_EYE] = { x: 0.58, y: 0.4, z: -0.04 };
    points[FACE_TOP] = { x: 0.5, y: 0.3, z: 0 };
    points[FACE_CHIN] = { x: 0.5, y: 0.7, z: 0 };
    const pose = headPose(points, 1)!;
    const apply = (m: number[], v: number[]) => [0, 1, 2].map((r) => m[r] * v[0] + m[3 + r] * v[1] + m[6 + r] * v[2]);
    for (const mirrored of [false, true]) {
      const turn = headTurn(pose, mirrored);
      // A turn, nothing stretched: each column unit length, square to the others.
      const col = (c: number) => turn.slice(c * 3, c * 3 + 3);
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) expect(col(a).reduce((sum, v, k) => sum + v * col(b)[k], 0)).toBeCloseTo(a === b ? 1 : 0);
    }
    // Unmirrored, the head's across axis seen in the image comes back as plain across.
    const across = pose.axes.slice(0, 3);
    expect(apply(headTurn(pose, false), across).map((v) => Math.round(v * 1000) / 1000 + 0)).toEqual([1, 0, 0]);
    // The mirror turns it the other way.
    expect(Math.sign(headTurn(pose, true)[2])).toBe(-Math.sign(headTurn(pose, false)[2]));
    expect(headTurn(pose, false)[2]).not.toBeCloseTo(0);
  });

  it("keeps the smoke's shaders to sines of smooth values, never hashed randoms (D-126)", () => {
    for (const source of [FLOW_FRAG, SMOKE_FRAG, PICTURE_FRAG]) expect(source).not.toMatch(/fract\s*\(\s*sin/);
  });

  it("drops only MediaPipe's status notes, never a real error", () => {
    expect(ENGINE_NOTE.test("INFO: Created TensorFlow Lite XNNPACK delegate for CPU.")).toBe(true);
    expect(ENGINE_NOTE.test("W0000 00:00:1765981234.123 landmark_projection_calculator.cc:186] Using NORM_RECT without IMAGE_DIMENSIONS")).toBe(true);
    expect(ENGINE_NOTE.test("E0000 00:00:1765981234.123 graph.cc:42] Failed")).toBe(false);
    expect(ENGINE_NOTE.test("TypeError: something broke")).toBe(false);
  });
});
