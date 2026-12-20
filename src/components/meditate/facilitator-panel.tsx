"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Bookmark, Check, Link2, Music2, Plus, RotateCcw, Save, Trash2, Upload, X } from "lucide-react";
import { fill, type MeditateCopy } from "@/content/meditate";
import {
  clampPattern,
  COLOR_KEYS,
  DEFAULT_SETTINGS,
  LOOK_KEYS,
  LOOKS,
  lookOf,
  MUSIC_SOURCES,
  MUSIC_TRACKS,
  PALETTES,
  parseSettings,
  PATTERN_PRESETS,
  PHASE_LIMITS,
  PHASE_SOUNDS,
  PHASES,
  presetOf,
  PRESET_KEYS,
  RANGES,
  toSearch,
  TRANSITION_KEYS,
  type MeditateSettings,
  type MusicTrack,
  type Palette,
  type PhaseSound,
  type PresetKey,
  type RangeKey,
  type ToggleKey,
  type TransitionSound,
} from "@/domain/breathing";
import type { PublicLocale } from "@/domain/locale";
import type { MirrorCopy } from "@/content/mirror";
import {
  BLEND_MODES,
  BODY_DEFAULTS,
  BODY_GRADIENTS,
  BODY_PRESETS,
  bodyToSearch,
  parseBody,
  BODY_DIAL_GROUPS,
  BODY_RANGES,
  FOG_TEXTURES,
  MAX_BODY_COLORS,
  VEIN_TEXTURES,
  type BodyGradient,
  type BodyPreset,
  type BodyRangeKey,
} from "@/domain/mirror";
import { localStore } from "./local-store";
import { textureFromFile, textureStores, type TextureSlot } from "./mirror/textures";
import { colorsOf, paletteFor } from "./palettes";

/**
 * The facilitator's settings (D-120). A side panel, not a modal: the light
 * stays in view and every change shows on it at once, so the person setting
 * up a session sees what the participant will see. The settings live in the
 * address, and "Copy link" hands them on.
 *
 * Two modes (founder's request, 2026-10-20). "Sencillo" is for someone who
 * only wants to pick a rhythm, a sound and a colour; "Avanzado" adds every
 * nuance: each phase's seconds, the guidance details, the opening and closing
 * sounds, a custom gradient, the light's shape, the background's direction,
 * and saving settings under a name. Switching mode changes only what is
 * shown, never the settings themselves.
 *
 * On the breathing mirror (D-177) a third tab, "Cuerpo", holds the body of
 * light's dials alone, so the founder can author it while watching it.
 *
 * Both modes open with the presets: the two shapes of the light (Simétrica,
 * Asimétrica) and every saved setup, one tap each, so whoever runs a session
 * can use what a colleague prepared without opening the advanced tools.
 */
const noSubscription = () => () => {};
const allPlayable = () => PLAYABLE_ALL;
const PLAYABLE_ALL = Object.fromEntries(Object.keys(MUSIC_TRACKS).map((k) => [k, true])) as Record<MusicTrack, boolean>;
let playableCache: Record<MusicTrack, boolean> | null = null;
/** Which tracks this browser can decode, asked once. */
const canPlayTracks = () => {
  if (!playableCache) {
    const probe = document.createElement("audio");
    playableCache = Object.fromEntries(
      (Object.keys(MUSIC_TRACKS) as MusicTrack[]).map((k) => [k, probe.canPlayType(MUSIC_TRACKS[k].type) !== ""]),
    ) as Record<MusicTrack, boolean>;
  }
  return playableCache;
};

type Mode = "simple" | "advanced" | "body";
const modeStore = localStore<Mode>("numadelic.meditate.mode", "simple", (v): v is Mode => v === "simple" || v === "advanced" || v === "body");

/** A saved setup: a name and the same query string a shared link carries. */
interface SavedSettings {
  name: string;
  search: string;
}
const MAX_SAVED = 30;
const savedStore = localStore<SavedSettings[]>("numadelic.meditate.saved", [], (v): v is SavedSettings[] =>
  Array.isArray(v) && v.every((x) => x && typeof x.name === "string" && typeof x.search === "string"),
);

/** Whether a saved query string is the setup on screen: compared as settings, so how it was written does not matter. */
const sameSettings = (search: string, current: string) => toSearch(parseSettings(new URLSearchParams(search))) === current;

const SIMPLE_TOGGLES: readonly ToggleKey[] = ["guidance", "voice"];
const ADVANCED_TOGGLES: readonly ToggleKey[] = ["countdown", "cycles", "countIn"];
const SHAPE_RANGES: readonly RangeKey[] = ["organic", "edge", "texture", "drift", "softness", "core", "fringe"];
const PERCENT: readonly RangeKey[] = ["volume", "musicVolume", "organic", "edge", "texture"];

export function FacilitatorPanel({
  open,
  onClose,
  copy,
  locale,
  settings,
  onChange,
  localTrack,
  onTrack,
  musicError,
  body,
}: {
  open: boolean;
  onClose: () => void;
  copy: MeditateCopy;
  locale: PublicLocale;
  settings: MeditateSettings;
  onChange: (next: MeditateSettings) => void;
  /** The name of the facilitator's own track, if they chose one. */
  localTrack: string | null;
  onTrack: (file: File | null) => void;
  musicError: boolean;
  /** On the breathing mirror: the words of the body of light's tab. */
  body?: MirrorCopy["body"];
}) {
  const [copied, setCopied] = useState(false);
  const t = copy.panel;
  const playable = useSyncExternalStore(noSubscription, canPlayTracks, allPlayable);
  const stored = useSyncExternalStore(modeStore.subscribe, modeStore.get, modeStore.server);
  // The body tab exists only on the mirror; anywhere else it opens as the simple mode.
  const mode: Mode = stored === "body" && !body ? "simple" : stored;
  const advanced = mode === "advanced";
  const bodyTab = mode === "body" && body ? body : null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });

  const set = (patch: Partial<MeditateSettings>) => {
    setCopied(false);
    onChange({ ...settings, ...patch });
  };
  const setPalette = (palette: Palette) => {
    // Custom starts from the colours on screen, unless the facilitator has already made their own.
    const untouched = COLOR_KEYS.every((k) => settings.colors[k] === DEFAULT_SETTINGS.colors[k]);
    if (palette === "custom" && settings.palette !== "custom" && untouched) {
      return set({ palette, colors: colorsOf(settings.palette) });
    }
    set({ palette });
  };
  const setPreset = (preset: PresetKey | "custom") => {
    if (preset === "custom") return set({ preset });
    set({ preset, pattern: { ...PATTERN_PRESETS[preset] } });
  };
  const look = lookOf(settings);
  const saved = useSyncExternalStore(savedStore.subscribe, savedStore.get, savedStore.server);
  const current = toSearch(settings);

  return (
    <aside id="m-panel" className="m-panel" aria-label={t.title} hidden={!open} lang={locale}>
      <div className="m-panel__head">
        <h2 className="m-panel__title">{t.title}</h2>
        <button type="button" className="m-icon" onClick={onClose} aria-label={t.close} title={t.close}>
          <X size={16} aria-hidden />
        </button>
      </div>
      <div className="m-modes" role="radiogroup" aria-label={t.modes.label}>
        {(body ? (["simple", "advanced", "body"] as const) : (["simple", "advanced"] as const)).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className="m-mode" onClick={() => modeStore.set(m)}>
            {m === "body" ? body?.tab : t.modes[m]}
          </button>
        ))}
      </div>
      <p className="m-panel__note">{bodyTab ? bodyTab.note : advanced ? t.modes.advancedNote : t.modes.simpleNote}</p>

      {bodyTab ? (
        <BodySection copy={bodyTab} settings={settings} set={set} format={number} />
      ) : (
        <>

      <section className="m-panel__section" aria-labelledby="m-s-presets">
        <h3 id="m-s-presets" className="cl-eyebrow">
          {t.sections.presets}
        </h3>
        <div className="m-chips" role="group" aria-label={t.sections.presets}>
          {LOOK_KEYS.map((key) => (
            <button key={key} type="button" aria-pressed={look === key} className="m-chip" onClick={() => set(LOOKS[key])}>
              {t.looks[key]}
            </button>
          ))}
          {saved.map((item) => (
            <button
              key={`saved:${item.name}`}
              type="button"
              aria-pressed={sameSettings(item.search, current)}
              className="m-chip m-chip--saved"
              onClick={() => onChange(parseSettings(new URLSearchParams(item.search)))}
            >
              <Bookmark size={12} aria-hidden />
              {item.name}
            </button>
          ))}
        </div>
      </section>

      <section className="m-panel__section" aria-labelledby="m-s-breath">
        <h3 id="m-s-breath" className="cl-eyebrow">
          {t.sections.breath}
        </h3>
        <div className="m-chips" role="radiogroup" aria-label={t.pattern}>
          {[...PRESET_KEYS, ...(advanced || settings.preset === "custom" ? (["custom"] as const) : [])].map((key) => (
            <button key={key} type="button" role="radio" aria-checked={settings.preset === key} className="m-chip" onClick={() => setPreset(key)}>
              {t.presets[key]}
            </button>
          ))}
        </div>
        {advanced
          ? PHASES.map((phase) => (
              <label key={phase} className="m-field">
                <span>{copy.phases[phase]}</span>
                <input
                  type="range"
                  min={PHASE_LIMITS.min}
                  max={PHASE_LIMITS.max}
                  step={PHASE_LIMITS.step}
                  value={settings.pattern[phase]}
                  onChange={(e) => {
                    const pattern = clampPattern({ ...settings.pattern, [phase]: Number(e.target.value) });
                    set({ pattern, preset: presetOf(pattern) });
                  }}
                />
                <output>{fill(t.seconds, number.format(settings.pattern[phase]))}</output>
              </label>
            ))
          : null}
      </section>

      <section className="m-panel__section" aria-labelledby="m-s-guide">
        <h3 id="m-s-guide" className="cl-eyebrow">
          {t.sections.guidance}
        </h3>
        {[...SIMPLE_TOGGLES, ...(advanced ? ADVANCED_TOGGLES : [])].map((key) => (
          <Toggle key={key} label={t.toggles[key]} checked={settings[key]} onChange={(v) => set({ [key]: v })} />
        ))}
        <label className="m-field m-field--select">
          <span>{t.phaseSound.label}</span>
          <select value={settings.phaseSound} onChange={(e) => set({ phaseSound: e.target.value as PhaseSound })}>
            {PHASE_SOUNDS.map((k) => (
              <option key={k} value={k}>
                {t.phaseSound.options[k]}
              </option>
            ))}
          </select>
        </label>
        <Range label={t.ranges.volume} k="volume" settings={settings} format={number} set={set} />
      </section>

      <section className="m-panel__section" aria-labelledby="m-s-music">
        <h3 id="m-s-music" className="cl-eyebrow">
          {t.sections.music}
        </h3>
        <Toggle label={t.toggles.music} checked={settings.music} onChange={(v) => set({ music: v })} />
        <div className="m-chips" role="radiogroup" aria-label={t.music.source}>
          {MUSIC_SOURCES.map((source) => {
            // A track this browser cannot decode (Ogg on an older iPhone) is shown, but not offered.
            const unplayable = source !== "file" && !playable[source];
            return (
              <button
                key={source}
                type="button"
                role="radio"
                aria-checked={settings.musicSource === source}
                className="m-chip"
                disabled={unplayable}
                title={unplayable ? t.music.unsupported : undefined}
                onClick={() => set({ musicSource: source })}
              >
                {t.music.sources[source]}
              </button>
            );
          })}
        </div>
        {settings.musicSource === "file" ? (
          <div className="m-music">
            <label className="cl-ghost m-music__pick">
              <Upload size={16} aria-hidden />
              <span>{t.music.choose}</span>
              <input type="file" accept="audio/*" onChange={(e) => onTrack(e.target.files?.[0] ?? null)} />
            </label>
            <p className="m-music__name">
              <Music2 size={14} aria-hidden />
              <span>{localTrack ?? t.music.none}</span>
            </p>
            <p className="m-panel__hint">{t.music.fileNote}</p>
          </div>
        ) : null}
        {musicError ? (
          <p className="m-panel__hint m-panel__hint--error" role="alert">
            {t.music.error}
          </p>
        ) : null}
        <Range label={t.ranges.musicVolume} k="musicVolume" settings={settings} format={number} set={set} disabled={!settings.music} />
        {advanced
          ? (["intro", "outro"] as const).map((which) => (
              <label key={which} className="m-field m-field--select">
                <span>{t.transitions[which]}</span>
                <select value={settings[which]} onChange={(e) => set({ [which]: e.target.value as TransitionSound })}>
                  {TRANSITION_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {t.transitions.sounds[k]}
                    </option>
                  ))}
                </select>
              </label>
            ))
          : null}
      </section>

      <section className="m-panel__section" aria-labelledby="m-s-light">
        <h3 id="m-s-light" className="cl-eyebrow">
          {t.sections.light}
        </h3>
        <div className="m-swatches" role="radiogroup" aria-label={t.palette}>
          {PALETTES.filter((p) => p !== "custom" || advanced || settings.palette === "custom").map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={settings.palette === p}
              className="m-swatch"
              onClick={() => setPalette(p)}
              title={t.palettes[p]}
            >
              <span className="m-swatch__dot" style={{ background: paletteFor({ palette: p, colors: settings.colors }).swatch }} aria-hidden />
              <span className="m-swatch__name">{t.palettes[p]}</span>
            </button>
          ))}
        </div>
        {advanced && settings.palette === "custom" ? (
          <div className="m-custom">
            <div
              className="m-custom__preview"
              aria-hidden
              style={{ "--c-light": settings.colors.light, "--c-a": settings.colors.a, "--c-b": settings.colors.b } as React.CSSProperties}
            />
            <div className="m-custom__colors">
              {COLOR_KEYS.map((key) => (
                <label key={key} className="m-color">
                  <input
                    type="color"
                    value={settings.colors[key]}
                    onChange={(e) => set({ colors: { ...settings.colors, [key]: e.target.value.toLowerCase() } })}
                  />
                  <span>{t.colors[key]}</span>
                  <output>{settings.colors[key]}</output>
                </label>
              ))}
            </div>
          </div>
        ) : null}
        <Range label={t.ranges.size} k="size" settings={settings} format={number} set={set} />
        {advanced ? (
          <>
            <Range label={t.ranges.depth} k="depth" settings={settings} format={number} set={set} />
            <Range label={t.ranges.glow} k="glow" settings={settings} format={number} set={set} />
          </>
        ) : null}
      </section>

      {advanced ? (
        <section className="m-panel__section" aria-labelledby="m-s-shape">
          <h3 id="m-s-shape" className="cl-eyebrow">
            {t.sections.shape}
          </h3>
          {SHAPE_RANGES.map((k) => (
            <Range key={k} label={t.ranges[k]} k={k} settings={settings} format={number} set={set} />
          ))}
        </section>
      ) : null}

      <section className="m-panel__section" aria-labelledby="m-s-bg">
        <h3 id="m-s-bg" className="cl-eyebrow">
          {t.sections.background}
        </h3>
        <Toggle label={t.toggles.stars} checked={settings.stars} onChange={(v) => set({ stars: v })} />
        {advanced ? (
          <>
            <Range label={t.ranges.ambient} k="ambient" settings={settings} format={number} set={set} />
            <Range label={t.ranges.angle} k="angle" settings={settings} format={number} set={set} />
          </>
        ) : null}
      </section>
        </>
      )}

      {advanced || bodyTab ? <SavedSettingsSection copy={copy} saved={saved} current={current} onApply={onChange} /> : null}

      <div className="m-panel__actions">
        <button
          type="button"
          className="cl-ghost"
          onClick={() => {
            const url = `${window.location.origin}${window.location.pathname}${toSearch(settings)}`;
            void navigator.clipboard?.writeText(url).then(() => setCopied(true));
          }}
        >
          {copied ? <Check size={16} aria-hidden /> : <Link2 size={16} aria-hidden />}
          <span aria-live="polite">{copied ? t.copied : t.copyLink}</span>
        </button>
        <button type="button" className="cl-ghost" onClick={() => set({ ...DEFAULT_SETTINGS, minutes: settings.minutes })}>
          <RotateCcw size={16} aria-hidden />
          <span>{t.reset}</span>
        </button>
      </div>
    </aside>
  );
}

/**
 * Saving settings under a name, and managing what is saved, in this browser
 * only. Each is stored as the query string a shared link carries, so it keeps
 * working as the settings grow: anything it does not name falls back to the
 * default. Saving under a name that exists replaces it. What is saved also
 * appears in the presets at the top of the panel, in either mode.
 */
function SavedSettingsSection({
  copy,
  saved,
  current,
  onApply,
}: {
  copy: MeditateCopy;
  saved: SavedSettings[];
  current: string;
  onApply: (next: MeditateSettings) => void;
}) {
  const t = copy.panel.saved;
  const [name, setName] = useState("");
  const [justSaved, setJustSaved] = useState<string | null>(null);

  const save = () => {
    const label = name.trim().slice(0, 60) || fill(t.fallbackName, saved.length + 1);
    const rest = saved.filter((x) => x.name !== label);
    savedStore.set([{ name: label, search: current }, ...rest].slice(0, MAX_SAVED));
    setName("");
    setJustSaved(label);
  };

  return (
    <section className="m-panel__section" aria-labelledby="m-s-saved">
      <h3 id="m-s-saved" className="cl-eyebrow">
        {t.title}
      </h3>
      <form
        className="m-save"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="m-save__name">
          <span className="cl-sr">{t.name}</span>
          <input type="text" value={name} maxLength={60} placeholder={t.placeholder} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className="cl-ghost m-save__button">
          <Save size={16} aria-hidden />
          <span>{t.save}</span>
        </button>
      </form>
      <p className="m-panel__hint" aria-live="polite">
        {justSaved ? fill(t.saved, justSaved) : t.note}
      </p>
      {saved.length === 0 ? (
        <p className="m-panel__hint">{t.empty}</p>
      ) : (
        <ul className="m-saved">
          {saved.map((item) => (
            <li key={item.name} className="m-saved__item" data-current={sameSettings(item.search, current) ? "" : undefined}>
              <span className="m-saved__name">{item.name}</span>
              <button type="button" className="m-chip" onClick={() => onApply(parseSettings(new URLSearchParams(item.search)))}>
                {t.apply}
              </button>
              <button
                type="button"
                className="m-icon m-saved__remove"
                aria-label={fill(t.remove, item.name)}
                title={fill(t.remove, item.name)}
                onClick={() => savedStore.set(saved.filter((x) => x.name !== item.name))}
              >
                <Trash2 size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The body of light's dials (mirror only): its colour, then each part of it. */
function BodySection({
  copy,
  settings,
  set,
  format,
}: {
  copy: MirrorCopy["body"];
  settings: MeditateSettings;
  set: (patch: Partial<MeditateSettings>) => void;
  format: Intl.NumberFormat;
}) {
  const b = settings.body;
  const change = (patch: Partial<MeditateSettings["body"]>) => set({ body: { ...b, ...patch } });
  const shown = (k: BodyRangeKey) =>
    k === "keep" || k === "reach" || k === "detail" || k === "trail" || k === "flow" ? `${Math.round(b[k] * 100)}%` : `${format.format(b[k])}×`;
  const colors = b.colors;
  // The flow only means something with two colours or more, in any of the three.
  const flowing = colors.length > 1 || b.auraColors.length > 1 || b.outlineColors.length > 1;
  const dials = (keys: readonly BodyRangeKey[]) =>
    keys
      .filter((k) => k !== "flow" || flowing)
      .map((k) => (
        <label key={k} className="m-field">
          <span>{copy.ranges[k]}</span>
          <input
            type="range"
            min={BODY_RANGES[k].min}
            max={BODY_RANGES[k].max}
            step={BODY_RANGES[k].step}
            value={b[k]}
            onChange={(e) => change({ [k]: Number(e.target.value) })}
          />
          <output>{shown(k)}</output>
        </label>
      ));
  const current = bodyKey(b);
  // A preset sets the body only, and the light's colours where it was made with them (D-198).
  const apply = (preset: BodyPreset) => {
    const from = parseSettings(new URLSearchParams(preset.search));
    set(preset.light ? { body: from.body, palette: from.palette, colors: from.colors } : { body: from.body });
  };
  return (
    <section className="m-panel__section" aria-labelledby="m-s-body">
      <h3 id="m-s-body" className="cl-eyebrow">
        {copy.title}
      </h3>
      {BODY_PRESETS.length > 0 && (
        <BodyGroup title={copy.groups.presets}>
          <div className="m-chips" role="group" aria-label={copy.groups.presets}>
            {BODY_PRESETS.map((preset) => (
              <button
                key={preset.name}
                type="button"
                className="m-chip"
                aria-pressed={current === bodyKey(parseBody(new URLSearchParams(preset.search)))}
                onClick={() => apply(preset)}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </BodyGroup>
      )}
      <BodyGroup title={copy.groups.smoke}>
        <ColorStops label={copy.color} colors={colors} copy={copy} onChange={(next) => change({ colors: next })} />
        {colors.length > 1 && (
          <label className="m-field m-field--select">
            <span>{copy.gradient}</span>
            <select value={b.gradient} onChange={(e) => change({ gradient: e.target.value as BodyGradient })}>
              {BODY_GRADIENTS.map((g) => (
                <option key={g} value={g}>
                  {copy.gradients[g]}
                </option>
              ))}
            </select>
          </label>
        )}
        {dials(BODY_DIAL_GROUPS.smoke)}
      </BodyGroup>
      <BodyGroup title={copy.groups.fog}>
        <Choice label={copy.fogTexture} value={b.fogTexture} options={FOG_TEXTURES} names={copy.fogTextures} onChange={(fogTexture) => change({ fogTexture })} />
        {b.fogTexture === "custom" && <OwnTexture slot="fog" copy={copy} />}
        {dials(BODY_DIAL_GROUPS.fog)}
      </BodyGroup>
      <BodyGroup title={copy.groups.veins}>
        <Choice label={copy.veinTexture} value={b.veinTexture} options={VEIN_TEXTURES} names={copy.veinTextures} onChange={(veinTexture) => change({ veinTexture })} />
        {b.veinTexture === "custom" && <OwnTexture slot="vein" copy={copy} />}
        <Choice label={copy.veinBlend} value={b.veinBlend} options={BLEND_MODES} names={copy.blendModes} onChange={(veinBlend) => change({ veinBlend })} />
        {dials(BODY_DIAL_GROUPS.veins)}
      </BodyGroup>
      <BodyGroup title={copy.groups.aura}>
        <OwnColors label={copy.auraColor} colors={b.auraColors} fallback={colors} copy={copy} onChange={(next) => change({ auraColors: next })} />
        <Choice label={copy.auraBlend} value={b.auraBlend} options={BLEND_MODES} names={copy.blendModes} onChange={(auraBlend) => change({ auraBlend })} />
        {dials(BODY_DIAL_GROUPS.aura)}
      </BodyGroup>
      <BodyGroup title={copy.groups.outline}>
        <OwnColors label={copy.outlineColor} colors={b.outlineColors} fallback={colors} copy={copy} onChange={(next) => change({ outlineColors: next })} />
        <Choice label={copy.outlineBlend} value={b.outlineBlend} options={BLEND_MODES} names={copy.blendModes} onChange={(outlineBlend) => change({ outlineBlend })} />
        {dials(BODY_DIAL_GROUPS.outline)}
      </BodyGroup>
      <BodyGroup title={copy.groups.motion}>{dials(BODY_DIAL_GROUPS.motion)}</BodyGroup>
      <BodyGroup title={copy.groups.body}>{dials(BODY_DIAL_GROUPS.body)}</BodyGroup>
      <button type="button" className="cl-ghost m-body-reset" onClick={() => set({ body: BODY_DEFAULTS })}>
        <RotateCcw size={16} aria-hidden />
        <span>{copy.reset}</span>
      </button>
    </section>
  );
}

/** The body's settings as one string, to tell which preset is in use. */
const bodyKey = (body: MeditateSettings["body"]) => {
  const q = new URLSearchParams();
  bodyToSearch(body, q);
  return q.toString();
};

/** One block of the Cuerpo tab: what belongs together, under its name (D-198). */
function BodyGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="m-body-group" role="group" aria-label={title}>
      <h4 className="m-body-group__title">{title}</h4>
      {children}
    </div>
  );
}

/** A select over a fixed list of choices, each with its name. */
function Choice<T extends string>({
  label,
  value,
  options,
  names,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  names: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <label className="m-field m-field--select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o} value={o}>
            {names[o]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The facilitator's own texture (D-198): pick a picture, see it, change or remove it. It stays in this browser. */
function OwnTexture({ slot, copy }: { slot: TextureSlot; copy: MirrorCopy["body"] }) {
  const store = textureStores[slot];
  const picture = useSyncExternalStore(store.subscribe, store.get, store.server);
  const [busy, setBusy] = useState(false);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      store.set(await textureFromFile(file));
    } catch {
      // A file the browser cannot read as a picture: nothing changes.
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="m-texture">
      {picture && <span className="m-texture__preview" aria-hidden style={{ backgroundImage: `url(${picture})` }} />}
      <label className="cl-ghost m-texture__pick" aria-busy={busy || undefined}>
        <Upload size={15} aria-hidden />
        <span>{picture ? copy.texture.change : copy.texture.upload}</span>
        <input type="file" accept="image/*" onChange={(e) => void choose(e.target.files?.[0])} />
      </label>
      {picture && (
        <button type="button" className="m-texture__remove" onClick={() => store.set("")}>
          {copy.texture.remove}
        </button>
      )}
      <p className="m-texture__note">{copy.texture.note}</p>
    </div>
  );
}

/** Colours offered when a stop is added: the body's purple, then a rose, a cyan and a gold. */
const BODY_SUGGESTIONS = ["#8251ff", "#ff6ad5", "#4fd8ff", "#ffc65c"];

/** One to four colours: a swatch each, add and remove, and the gradient they make. */
function ColorStops({
  label,
  colors,
  copy,
  onChange,
  quiet,
}: {
  label: string;
  colors: readonly string[];
  copy: MirrorCopy["body"];
  onChange: (colors: string[]) => void;
  /** Under its own select, which already names it: the label is left blank (screen readers still hear it). */
  quiet?: boolean;
}) {
  const setColor = (i: number, value: string) => onChange(colors.map((c, j) => (j === i ? value.toLowerCase() : c)));
  // A new stop starts from a colour not yet in the gradient.
  const addColor = () => onChange([...colors, BODY_SUGGESTIONS.find((c) => !colors.includes(c)) ?? colors[colors.length - 1]]);
  const removeColor = (i: number) => onChange(colors.filter((_, j) => j !== i));
  return (
    <div className="m-body-colors" role="group" aria-label={label}>
      <span className="m-body-colors__label" aria-hidden={quiet || undefined}>
        {quiet ? "" : label}
      </span>
      <div className="m-body-colors__stops">
        {colors.map((c, i) => (
          <span key={i} className="m-body-stop">
            <label className="m-color">
              <input type="color" value={c} aria-label={`${label} ${i + 1}`} onChange={(e) => setColor(i, e.target.value)} />
            </label>
            {colors.length > 1 && (
              <button type="button" className="m-body-stop__remove" aria-label={`${copy.removeColor} (${i + 1})`} title={copy.removeColor} onClick={() => removeColor(i)}>
                <X size={11} aria-hidden />
              </button>
            )}
          </span>
        ))}
        {colors.length < MAX_BODY_COLORS && (
          <button type="button" className="m-body-add" aria-label={copy.addColor} title={copy.addColor} onClick={addColor}>
            <Plus size={16} aria-hidden />
          </button>
        )}
      </div>
      <span className="m-body-colors__ramp" aria-hidden style={{ background: colors.length > 1 ? `linear-gradient(90deg, ${colors.join(", ")})` : colors[0] }} />
    </div>
  );
}

type ColorMode = "smoke" | "solid" | "gradient";

/**
 * The aura's or the outline's colours (D-196): as the smoke's, one solid
 * colour, or a gradient of their own. Starts from the smoke's colours.
 */
function OwnColors({
  label,
  colors,
  fallback,
  copy,
  onChange,
}: {
  label: string;
  colors: readonly string[];
  fallback: readonly string[];
  copy: MirrorCopy["body"];
  onChange: (colors: string[]) => void;
}) {
  const mode: ColorMode = colors.length === 0 ? "smoke" : colors.length === 1 ? "solid" : "gradient";
  const choose = (next: ColorMode) => {
    const first = colors[0] ?? fallback[0];
    if (next === "smoke") onChange([]);
    else if (next === "solid") onChange([first]);
    else if (colors.length > 1) onChange([...colors]);
    else {
      const from = colors.length ? [first] : fallback.slice(0, MAX_BODY_COLORS);
      onChange(from.length > 1 ? from : [first, BODY_SUGGESTIONS.find((c) => c !== first) ?? "#ff6ad5"]);
    }
  };
  return (
    <>
      <label className="m-field m-field--select">
        <span>{label}</span>
        <select value={mode} onChange={(e) => choose(e.target.value as ColorMode)}>
          {(["smoke", "solid", "gradient"] as const).map((m) => (
            <option key={m} value={m}>
              {copy.colorModes[m]}
            </option>
          ))}
        </select>
      </label>
      {mode !== "smoke" && <ColorStops label={label} colors={colors} copy={copy} onChange={onChange} quiet />}
    </>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="m-toggle">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="m-toggle__track" aria-hidden />
    </label>
  );
}

function Range({
  label,
  k,
  settings,
  format,
  set,
  disabled,
}: {
  label: string;
  k: RangeKey;
  settings: MeditateSettings;
  format: Intl.NumberFormat;
  set: (patch: Partial<MeditateSettings>) => void;
  disabled?: boolean;
}) {
  const { min, max, step } = RANGES[k];
  const value = settings[k];
  return (
    <label className="m-field" data-disabled={disabled ? "" : undefined}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => set({ [k]: Number(e.target.value) })}
      />
      <output>{PERCENT.includes(k) ? `${Math.round(value * 100)}%` : k === "angle" ? `${value}°` : `${format.format(value)}×`}</output>
    </label>
  );
}
