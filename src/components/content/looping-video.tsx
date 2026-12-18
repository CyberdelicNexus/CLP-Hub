"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { LOOP_CLIP_COPY } from "@/content/study-pages";
import { isPublicLocale } from "@/domain/locale";
import { cn } from "@/lib/utils";

/** Below this width (30rem) a clip is "narrow" and uses its portrait file.
 * Must match the `@max-[30rem]` container query in the class list below. */
const NARROW_REM = 30;

/**
 * A short silent clip shown like an animated image (D-178, D-179): no player
 * chrome, muted, repeating, started on its own.
 *
 * Why a video and not a GIF: the same 3-second clip as a GIF is 10 to 20 times
 * heavier (clip 04: 235 KB as MP4, 4.6 MB as GIF), loses colour to a
 * 256-colour palette, and cannot be paused.
 *
 * - Pausing: one button covers the clip; clicking or tapping anywhere on it,
 *   or Enter/Space when focused, pauses and resumes. Its play/pause icon is
 *   always shown while paused and on hover or focus while playing. Content
 *   that moves for more than 5 seconds needs a way to stop it (WCAG 2.2.2).
 * - Reduced motion: started from script rather than with `autoplay`, so a
 *   reader whose system asks for reduced motion gets the first frame and the
 *   play button. The same happens when the browser refuses to start it (iOS
 *   Low Power Mode, data saver).
 * - Shape: a single file is shown in its own proportions (the frame starts
 *   at 4:3, the shape the study's clips are cut to, and takes the file's
 *   real shape once it loads), never cropped.
 * - Portrait file: with a `mobileUrl`, the clip measures its own width, not
 *   the screen's, so a clip in a side column on a laptop uses the 4:5 file
 *   just as a phone does. The frame is 16:9 or 4:5 by the same rule, through
 *   a container query, so the space is right before the file loads.
 */
export function LoopingVideo({
  url,
  mobileUrl,
  description,
}: {
  url: string;
  mobileUrl?: string;
  description?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [paused, setPaused] = useState(true);
  const [copy, setCopy] = useState(LOOP_CLIP_COPY.es);
  const [ratio, setRatio] = useState("4 / 3");

  // Pick the file once, from the clip's own width, and the button's language
  // from the content around it.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const lang = wrap.closest("[lang]")?.getAttribute("lang");
    if (isPublicLocale(lang)) setCopy(LOOP_CLIP_COPY[lang]);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    setSrc(mobileUrl && wrap.clientWidth < NARROW_REM * rem ? mobileUrl : url);
  }, [url, mobileUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !src) return;
    el.muted = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.play().catch(() => {});
  }, [src]);

  function toggle() {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }

  return (
    <div ref={wrapRef} className="group/clip @container relative w-full">
      <video
        ref={videoRef}
        src={src ?? undefined}
        muted
        loop
        playsInline
        preload="auto"
        aria-label={description}
        onLoadedMetadata={(e) => {
          const { videoWidth, videoHeight } = e.currentTarget;
          if (videoWidth && videoHeight) setRatio(`${videoWidth} / ${videoHeight}`);
        }}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
        style={mobileUrl ? undefined : { aspectRatio: ratio }}
        className={cn(
          "w-full rounded-2xl bg-black object-cover ring-1 ring-foreground/10",
          mobileUrl && "aspect-video @max-[30rem]:aspect-[4/5]",
        )}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={paused ? copy.play : copy.pause}
        className="absolute inset-0 rounded-2xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span
          aria-hidden
          className={cn(
            "absolute right-3 bottom-3 flex size-9 items-center justify-center rounded-full bg-black/55 text-white transition-opacity",
            paused ? "opacity-100" : "opacity-0 group-hover/clip:opacity-100 group-focus-within/clip:opacity-100",
          )}
        >
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
        </span>
      </button>
    </div>
  );
}
