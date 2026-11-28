import { useEffect, useRef } from "react";
import type { SimState, Vec3 } from "../sim/types";
import { getPlane, sampleAnatomy, viewQuality } from "../sim/anatomy";
import {
  aliasFrequency,
  effectivePrf,
  nyquistVelocity,
  spectralSample,
} from "../sim/physics";

export interface SpectralDisplayProps {
  state: SimState;
  phase: number;
  frozen: boolean;
  onGateChange?: (depth: number, lateral: number) => void;
}

const W = 720;
const H = 220;
const LEFT = 58;
const TOP = 20;
const BOTTOM = 190;
const RIGHT = W - 22;
const wrap = (v: number) => ((v % 1) + 1) % 1;
const clamp = (n: number, low: number, high: number) =>
  Math.min(high, Math.max(low, n));
function grain(x: number, y: number) {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

export function SpectralDisplay({
  state,
  phase,
  frozen,
}: SpectralDisplayProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lastDraw = useRef(0);
  const lastState = useRef<SimState | null>(null);
  useEffect(() => {
    const now = performance.now();
    if (!frozen && lastState.current === state && now - lastDraw.current < 35)
      return;
    lastDraw.current = now;
    lastState.current = state;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    ctx.direction = "ltr";
    const settings = state.settings;
    const duration = (4 * 50) / settings.sweepSpeed;
    const width = RIGHT - LEFT;
    const height = BOTTOM - TOP;
    ctx.fillStyle = "#030608";
    ctx.fillRect(0, 0, W, H);
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "#6f8996";

    if (state.mode === "M") {
      const plane = getPlane(state);
      const quality = viewQuality(state);
      const angle =
        (settings.gateLateral * settings.sectorWidth * Math.PI) / 360;
      const ray: Vec3 = [
        plane.forward[0] * Math.cos(angle) + plane.right[0] * Math.sin(angle),
        plane.forward[1] * Math.cos(angle) + plane.right[1] * Math.sin(angle),
        plane.forward[2] * Math.cos(angle) + plane.right[2] * Math.sin(angle),
      ];
      const rw = 280;
      const rh = 85;
      const buffer = ctx.createImageData(rw, rh);
      for (let x = 0; x < rw; x++) {
        const t = wrap(
          phase - ((1 - x / (rw - 1)) * duration * state.heartRate) / 60,
        );
        for (let y = 0; y < rh; y++) {
          const depth = (y / (rh - 1)) * settings.depth;
          const point: Vec3 = [
            plane.origin[0] + ray[0] * depth,
            plane.origin[1] + ray[1] * depth,
            plane.origin[2] + ray[2] * depth,
          ];
          const sample = sampleAnatomy(point, t, state.scenario);
          const value =
            255 *
            Math.pow(
              clamp(((sample.echo * settings.gain) / 55) * quality, 0, 1),
              0.7,
            ) *
            (0.4 + grain(x, y) * 0.65);
          const i = (y * rw + x) * 4;
          buffer.data[i] = value;
          buffer.data[i + 1] = value;
          buffer.data[i + 2] = value;
          buffer.data[i + 3] = 255;
        }
      }
      const raster = document.createElement("canvas");
      raster.width = rw;
      raster.height = rh;
      raster.getContext("2d")?.putImageData(buffer, 0, 0);
      ctx.drawImage(raster, LEFT, TOP, width, height);
      ctx.textAlign = "right";
      for (let d = 0; d <= settings.depth; d += 4)
        ctx.fillText(`${d}`, LEFT - 9, TOP + (d / settings.depth) * height + 3);
      ctx.fillText("cm", LEFT - 8, 12);
    } else {
      const prf = effectivePrf(settings.prf, settings.sampleDepth);
      const max =
        state.mode === "CW"
          ? settings.velocityScale
          : nyquistVelocity(prf, settings.frequency);
      const lower =
        state.mode === "CW"
          ? (-1 + settings.baseline * 2) * max
          : (-1 + settings.baseline * 2) * max;
      const upper = lower + max * 2;
      const toY = (v: number) =>
        BOTTOM - ((v - lower) / (upper - lower)) * height;
      const zeroY = toY(0);
      ctx.strokeStyle = "#1b2a31";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const y = TOP + (i * height) / 4;
        ctx.beginPath();
        ctx.moveTo(LEFT, y);
        ctx.lineTo(RIGHT, y);
        ctx.stroke();
        ctx.textAlign = "right";
        ctx.fillStyle = "#71909e";
        ctx.fillText(
          (upper - (i / 4) * (upper - lower)).toFixed(
            state.mode === "TDI" ? 2 : 1,
          ),
          LEFT - 8,
          y + 3,
        );
      }
      ctx.fillText("m/s", LEFT - 8, 12);
      ctx.strokeStyle = "#82949d";
      ctx.beginPath();
      ctx.moveTo(LEFT, zeroY);
      ctx.lineTo(RIGHT, zeroY);
      ctx.stroke();
      const isTissue = state.mode === "TDI";
      let anyValid = false;
      for (let x = 0; x < width; x += 2) {
        const t = wrap(
          phase - ((1 - x / width) * duration * state.heartRate) / 60,
        );
        const sample = spectralSample(state, t);
        if (
          !sample.valid ||
          Math.abs(sample.measuredVelocity) < settings.wallFilter / 100
        )
          continue;
        anyValid = true;
        const v = sample.displayedVelocity;
        const y = clamp(toY(v), TOP, BOTTOM);
        const gain = settings.gain / 80;
        // The velocity distribution is illustrative. Each frequency bin is
        // wrapped independently so aliasing crosses the scale boundary rather
        // than filling a fictitious band from zero to an already wrapped peak.
        for (let bin = 1; bin <= 40; bin++) {
          const fraction = bin / 40;
          const raw = sample.measuredVelocity * fraction;
          if (Math.abs(raw) < settings.wallFilter / 100) continue;
          let displayed = raw * (settings.invert ? -1 : 1);
          if (state.mode !== "CW") {
            const frequency = (2 * settings.frequency * 1e6 * displayed) / 1540;
            displayed =
              (aliasFrequency(frequency, prf, settings.baseline) * 1540) /
              (2 * settings.frequency * 1e6);
          }
          if (displayed < lower || displayed > upper) continue;
          const py = toY(displayed);
          const intensity =
            (0.1 + fraction * fraction * 0.65) *
            grain(x + Math.floor(t * 200), bin) *
            gain;
          if (intensity < 0.04) continue;
          ctx.fillStyle = isTissue
            ? `rgba(236,181,91,${clamp(intensity, 0, 1)})`
            : `rgba(215,226,225,${clamp(intensity, 0, 1)})`;
          ctx.fillRect(LEFT + x, py, 2, 2);
        }
        ctx.fillStyle =
          sample.aliased || sample.clipped
            ? `rgba(246,181,90,${clamp(gain * 0.8, 0, 1)})`
            : isTissue
              ? `rgba(240,196,117,${clamp(gain * 0.78, 0, 1)})`
              : `rgba(228,238,231,${clamp(gain * 0.68, 0, 1)})`;
        ctx.fillRect(LEFT + x, y, 2, 1.3);
      }
      if (!anyValid) {
        ctx.fillStyle = "#81939c";
        ctx.textAlign = "center";
        ctx.font = "13px sans-serif";
        ctx.fillText(
          "سیگنال مناسب در مسیر نمونه وجود ندارد",
          LEFT + width / 2,
          TOP + height / 2 - 12,
        );
      }
      const current = spectralSample(state, phase);
      if (current.aliased || current.clipped) {
        ctx.textAlign = "right";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillStyle = "#f4bf6c";
        ctx.fillText(current.aliased ? "ALIASING" : "SCALE CLIPPED", RIGHT, 12);
      }
    }
    ctx.strokeStyle = "#29414b";
    ctx.beginPath();
    ctx.moveTo(LEFT, TOP);
    ctx.lineTo(LEFT, BOTTOM);
    ctx.lineTo(RIGHT, BOTTOM);
    ctx.stroke();
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#6f8996";
    for (let i = 0; i <= 4; i++) {
      const x = LEFT + (width * i) / 4;
      ctx.fillText(`${(((4 - i) / 4) * duration).toFixed(1)}`, x, H - 12);
    }
    ctx.textAlign = "right";
    ctx.fillText("s", W - 6, H - 12);
    ctx.textAlign = "left";
    ctx.fillStyle = "#b7c9ca";
    ctx.fillText(
      `${state.mode}  ·  ${settings.sweepSpeed} mm/s${frozen ? "  ·  FROZEN" : ""}`,
      LEFT + 8,
      12,
    );
    // The right edge is the current shared modeled phase, not an independently advancing clock.
    ctx.strokeStyle = "#4dd4b5";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(RIGHT, TOP);
    ctx.lineTo(RIGHT, BOTTOM);
    ctx.stroke();
  }, [state, phase, frozen]);
  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      role="img"
      aria-label={
        state.mode === "M"
          ? "نمودار حرکت M-mode مدل‌شده"
          : `طیف داپلر ${state.mode} مدل‌شده`
      }
      data-testid="spectral-canvas"
      style={{
        display: "block",
        width: "100%",
        height: "auto",
        background: "#030608",
      }}
    />
  );
}

export default SpectralDisplay;
