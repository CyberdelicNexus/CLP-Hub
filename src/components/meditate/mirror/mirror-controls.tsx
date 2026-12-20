"use client";

import { useSyncExternalStore } from "react";
import { Camera, CameraOff } from "lucide-react";
import { fill } from "@/content/meditate";
import type { MirrorCopy } from "@/content/mirror";
import { MirrorCamera, type MirrorSnapshot } from "./camera";

/** The breathing mirror's controls (D-177): the camera button, its state, and where to stand. */
function useCamera(camera: MirrorCamera): MirrorSnapshot {
  return useSyncExternalStore(camera.subscribe, camera.getSnapshot, () => MirrorCamera.serverSnapshot);
}

/** Under the title before a session: turn the camera on, and what becomes of the image. */
export function MirrorIntro({ camera, copy }: { camera: MirrorCamera; copy: MirrorCopy["camera"] }) {
  const { camera: status, tracking, loaded } = useCamera(camera);
  const note =
    status === "denied"
      ? copy.denied
      : status === "unavailable"
        ? copy.unavailable
        : tracking === "failed"
          ? copy.failed
          : status === "starting" || (status === "on" && tracking === "loading")
            ? tracking === "loading" && loaded > 0
              ? fill(copy.loading, Math.min(loaded, 99))
              : copy.starting
            : copy.privacy;
  return (
    <div className="m-camera">
      {status === "on" || status === "starting" ? null : (
        <button type="button" className="cl-ghost m-camera__button" onClick={() => void camera.start()}>
          <Camera size={16} aria-hidden />
          <span>{copy.enable}</span>
        </button>
      )}
      <p className="m-camera__note" role="status">
        {note}
      </p>
    </div>
  );
}

/** In the bar: the camera on or off, at any time. */
export function MirrorToggle({ camera, copy }: { camera: MirrorCamera; copy: MirrorCopy["camera"] }) {
  const { camera: status } = useCamera(camera);
  const on = status === "on" || status === "starting";
  const label = on ? copy.disable : copy.enable;
  return (
    <button type="button" className="m-icon" aria-pressed={on} onClick={() => (on ? camera.stop() : void camera.start())} aria-label={label} title={label}>
      {on ? <Camera size={16} aria-hidden /> : <CameraOff size={16} aria-hidden />}
    </button>
  );
}

/** Over the picture while the camera is on: come into view, or step back. */
export function MirrorHint({ camera, copy }: { camera: MirrorCamera; copy: MirrorCopy["camera"] }) {
  const { camera: status, tracking, framing } = useCamera(camera);
  const hint = status !== "on" || tracking !== "ready" ? null : framing === "none" ? copy.frame : framing === "close" ? copy.close : null;
  return (
    <p className="m-mirror-hint" role="status" data-shown={hint ? "" : undefined}>
      {hint ? <span key={hint}>{hint}</span> : null}
    </p>
  );
}

/**
 * Which camera, when there is more than one: a laptop's own beside a desk
 * camera, a virtual camera, a phone's front and back. Shown once the camera
 * is allowed, since only then does the browser name them.
 */
export function MirrorPicker({ camera, copy }: { camera: MirrorCamera; copy: MirrorCopy["camera"] }) {
  const { camera: status, devices, device } = useCamera(camera);
  if ((status !== "on" && status !== "starting") || devices.length < 2) return null;
  return (
    <label className="m-camera-pick">
      <span className="cl-sr">{copy.choose}</span>
      <select value={device} onChange={(e) => void camera.choose(e.target.value)} title={copy.choose}>
        {devices.some((d) => d.id === device) ? null : <option value={device}>{copy.choose}</option>}
        {devices.map((d, i) => (
          <option key={d.id} value={d.id}>
            {d.label || fill(copy.unnamed, i + 1)}
          </option>
        ))}
      </select>
    </label>
  );
}
