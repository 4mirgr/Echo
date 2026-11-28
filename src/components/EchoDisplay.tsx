import { useEffect, useRef } from "react";
import type { Plane, SimState, Vec3 } from "../sim/types";
import { getPlane, sampleAnatomy, viewQuality } from "../sim/anatomy";
import { aliasFrequency, effectivePrf, nyquistVelocity } from "../sim/physics";

export interface EchoDisplayProps {
  state: SimState;
  phase: number;
  frozen: boolean;
  onGateChange?: (depth: number, lateral: number) => void;
}

const W = 720;
const H = 520;
const APEX_X = W / 2;
const APEX_Y = 30;
const RADIUS = H - 70;
const DEG = Math.PI / 180;
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

function noise(x: number, y: number) {
  let n = (Math.imul(x + 1, 374761393) + Math.imul(y + 7, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function coherentNoise(x: number, y: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const tx = x - ix;
  const ty = y - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  return (
    (noise(ix, iy) * (1 - sx) + noise(ix + 1, iy) * sx) * (1 - sy) +
    (noise(ix, iy + 1) * (1 - sx) + noise(ix + 1, iy + 1) * sx) * sy
  );
}

function worldPoint(plane: Plane, angle: number, depth: number): Vec3 {
  const along = Math.cos(angle) * depth;
  const across = Math.sin(angle) * depth;
  return [
    plane.origin[0] + plane.forward[0] * along + plane.right[0] * across,
    plane.origin[1] + plane.forward[1] * along + plane.right[1] * across,
    plane.origin[2] + plane.forward[2] * along + plane.right[2] * across,
  ];
}

function tgcGain(values: [number, number, number], depthFraction: number) {
  const t = clamp(depthFraction * 2, 0, 2);
  const i = Math.min(1, Math.floor(t));
  return Math.pow(
    10,
    (values[i] * (1 - (t - i)) + values[i + 1] * (t - i) - 50) / 65,
  );
}

export function EchoDisplay({
  state,
  phase,
  frozen,
  onGateChange,
}: EchoDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const previousColors = useRef<Float32Array | null>(null);
  const lastState = useRef<SimState | null>(null);
  const lastDraw = useRef(0);
  const lastPhase = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const now = performance.now();
    if (!frozen && lastState.current === state && now - lastDraw.current < 35)
      return;
    const delta =
      lastPhase.current === null
        ? 0
        : (((phase - lastPhase.current) % 1) + 1) % 1;
    if (lastState.current !== state || frozen || delta > 0.15)
      previousColors.current = null;
    lastPhase.current = phase;
    lastState.current = state;
    lastDraw.current = now;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.direction = "ltr";
    const raster = offscreenRef.current ?? document.createElement("canvas");
    offscreenRef.current = raster;
    const rw = 336;
    const rh = 243;
    if (raster.width !== rw) raster.width = rw;
    if (raster.height !== rh) raster.height = rh;
    const rctx = raster.getContext("2d");
    if (!rctx) return;
    const image = rctx.createImageData(rw, rh);
    const pixels = image.data;
    const plane = getPlane(state);
    const quality = viewQuality(state);
    const settings = state.settings;
    const halfAngle = (settings.sectorWidth * DEG) / 2;
    const pxScale = RADIUS / settings.depth;
    const prf = effectivePrf(settings.prf, settings.depth);
    const nyquist = nyquistVelocity(prf, settings.frequency);
    const colorMemory = previousColors.current ?? new Float32Array(rw * rh);
    previousColors.current = colorMemory;
    const retain = clamp(settings.persistence / 100, 0, 0.88);

    for (let py = 0; py < rh; py++) {
      const y = (py * H) / rh - APEX_Y;
      if (y <= 0) continue;
      for (let px = 0; px < rw; px++) {
        const x = (px * W) / rw - APEX_X;
        const radius = Math.hypot(x, y);
        const angle = Math.atan2(x, y);
        if (radius > RADIUS || Math.abs(angle) > halfAngle) continue;
        const depth = radius / pxScale;
        const at = worldPoint(plane, angle, depth);
        const sample = sampleAnatomy(at, phase, state.scenario);
        const grain = noise(px, py);
        // Correlated, multiplicative scattering texture rather than white
        // pixel noise. Spatial tissue heterogeneity follows world coordinates
        // so moving a scan plane does not merely rotate a fixed drawing.
        const correlation = coherentNoise(px * 0.72, py * 1.38);
        const speckle =
          Math.sqrt(-2 * Math.log(Math.max(0.006, correlation))) / 1.55;
        const tissueHeterogeneity =
          0.28 +
          0.72 *
            coherentNoise(at[0] * 1.7 + at[2] * 0.8, at[1] * 1.1 - at[2] * 0.6);
        const focus =
          0.86 + 0.14 * Math.exp(-((depth - settings.focus) ** 2) / 12);
        const attenuation = Math.exp(-depth * settings.frequency * 0.018);
        const lowEchoSuppression = sample.echo < 0.04 ? 0.3 : 1;
        const interfaceBoost = sample.echo > 0.82 ? 1.12 : 1;
        const signal =
          Math.max(0, sample.echo) *
          lowEchoSuppression *
          tissueHeterogeneity *
          tgcGain(settings.tgc, depth / settings.depth) *
          (settings.gain / 52) *
          attenuation *
          focus *
          quality;
        const compression = Math.log1p(signal * 32) / Math.log(33);
        const gamma = 1.6 - (settings.dynamicRange - 40) / 110;
        let gray =
          232 *
          Math.pow(clamp(compression, 0, 1), gamma) *
          (0.32 + speckle * 0.55) *
          interfaceBoost;
        gray += (grain * 2.2 * settings.gain) / 55;
        // Contact loss changes the sampled signal instead of preserving a perfect image.
        if (quality < 0.12) gray *= 0.15;
        const index = (py * rw + px) * 4;
        let red = gray;
        let green = gray;
        let blue = gray;

        if (
          state.mode === "Color" &&
          Math.abs(angle / halfAngle - settings.roiLateral) <
            settings.roiWidth &&
          Math.abs(depth / settings.depth - settings.roiDepth) <
            settings.roiHeight / 2
        ) {
          const ray: Vec3 = [
            -(
              plane.forward[0] * Math.cos(angle) +
              plane.right[0] * Math.sin(angle)
            ),
            -(
              plane.forward[1] * Math.cos(angle) +
              plane.right[1] * Math.sin(angle)
            ),
            -(
              plane.forward[2] * Math.cos(angle) +
              plane.right[2] * Math.sin(angle)
            ),
          ];
          const velocity =
            sample.flow[0] * ray[0] +
            sample.flow[1] * ray[1] +
            sample.flow[2] * ray[2];
          const present =
            Math.abs(velocity) > settings.wallFilter / 100 && quality > 0.15;
          let normalized = 0;
          if (present) {
            const shift =
              (2 *
                settings.frequency *
                1e6 *
                velocity *
                (settings.invert ? -1 : 1)) /
              1540;
            const wrapped = aliasFrequency(shift, prf, settings.baseline);
            normalized =
              (wrapped * 1540) /
              (2 * settings.frequency * 1e6) /
              Math.max(nyquist, 0.001);
          }
          const mi = py * rw + px;
          colorMemory[mi] =
            normalized * (1 - retain) + colorMemory[mi] * retain;
          const v = colorMemory[mi];
          const strength = clamp(Math.abs(v) * (settings.colorGain / 58), 0, 1);
          if (strength > 0.025 && sample.echo < 0.45 && quality > 0.15) {
            const texture = 0.6 + grain * 0.4;
            const amount = 0.8 * clamp(settings.colorGain / 60, 0, 1);
            const c = strength * 220 * texture;
            red = gray * (1 - amount) + (v > 0 ? 72 + c : c * 0.08) * amount;
            green =
              gray * (1 - amount) +
              (strength > 0.78 ? c * 0.75 : c * 0.12) * amount;
            blue = gray * (1 - amount) + (v < 0 ? 90 + c : c * 0.08) * amount;
          }
        }
        pixels[index] = clamp(red, 0, 255);
        pixels[index + 1] = clamp(green, 0, 255);
        pixels[index + 2] = clamp(blue, 0, 255);
        pixels[index + 3] = 255;
      }
    }
    // A spatial point-spread approximation: lower transmit frequency and
    // tissue away from the focal depth broaden lateral response. This changes
    // edge resolution as well as brightness; it is not a wave-equation solver.
    const sourcePixels = new Uint8ClampedArray(pixels);
    for (let py = 1; py < rh - 1; py++) {
      const depth = Math.max(0, ((py * H) / rh - APEX_Y) / pxScale);
      const broadening = clamp(
        0.26 *
          (3 / settings.frequency) *
          (1 + Math.abs(depth - settings.focus) / 5),
        0.16,
        0.78,
      );
      for (let px = 2; px < rw - 2; px++) {
        const index = (py * rw + px) * 4;
        if (!sourcePixels[index + 3]) continue;
        for (let channel = 0; channel < 3; channel++) {
          pixels[index + channel] =
            sourcePixels[index + channel] * (1 - broadening) +
            (sourcePixels[index - 4 + channel] +
              sourcePixels[index + 4 + channel]) *
              broadening *
              0.4 +
            (sourcePixels[index - 8 + channel] +
              sourcePixels[index + 8 + channel]) *
              broadening *
              0.1;
        }
      }
    }
    rctx.putImageData(image, 0, 0);
    ctx.fillStyle = "#030608";
    ctx.fillRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(raster, 0, 0, W, H);

    // A thin fan boundary and centimeter ticks keep the modeled scan spatially calibrated.
    ctx.lineWidth = 0.8;
    ctx.strokeStyle = "rgba(153,178,188,.16)";
    ctx.beginPath();
    ctx.moveTo(APEX_X, APEX_Y);
    ctx.arc(
      APEX_X,
      APEX_Y,
      RADIUS,
      Math.PI / 2 - halfAngle,
      Math.PI / 2 + halfAngle,
    );
    ctx.closePath();
    ctx.stroke();
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillStyle = "#a3bac6";
    for (let d = 2; d <= settings.depth; d += 2) {
      const r = d * pxScale;
      const tx = APEX_X + Math.sin(halfAngle) * r;
      const ty = APEX_Y + Math.cos(halfAngle) * r;
      ctx.strokeStyle = "#849ba7";
      ctx.beginPath();
      ctx.moveTo(tx + 3, ty);
      ctx.lineTo(tx + 9, ty);
      ctx.stroke();
      ctx.fillText(String(d), tx + 13, ty + 4);
    }
    const focusY = APEX_Y + Math.cos(halfAngle) * settings.focus * pxScale;
    const focusX = APEX_X + Math.sin(halfAngle) * settings.focus * pxScale;
    ctx.fillStyle = "#60d6bf";
    ctx.beginPath();
    ctx.moveTo(focusX + 6, focusY);
    ctx.lineTo(focusX + 15, focusY - 5);
    ctx.lineTo(focusX + 15, focusY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#d3e0df";
    ctx.beginPath();
    ctx.arc(APEX_X - 15, APEX_Y + 4, 3, 0, Math.PI * 2);
    ctx.fill();

    if (["PW", "CW", "TDI", "M"].includes(state.mode)) {
      const angle = settings.gateLateral * halfAngle;
      const endX = APEX_X + Math.sin(angle) * RADIUS;
      const endY = APEX_Y + Math.cos(angle) * RADIUS;
      ctx.strokeStyle = "#f2ca75";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.moveTo(APEX_X, APEX_Y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);
      if (state.mode === "PW" || state.mode === "TDI") {
        const r = settings.sampleDepth * pxScale;
        const spread = Math.max(4, ((settings.sampleWidth / 10) * pxScale) / 2);
        const gx = APEX_X + Math.sin(angle) * r;
        const gy = APEX_Y + Math.cos(angle) * r;
        ctx.lineWidth = 2;
        for (const side of [-1, 1]) {
          const mx = gx + Math.sin(angle) * spread * side;
          const my = gy + Math.cos(angle) * spread * side;
          ctx.beginPath();
          ctx.moveTo(mx - Math.cos(angle) * 8, my + Math.sin(angle) * 8);
          ctx.lineTo(mx + Math.cos(angle) * 8, my - Math.sin(angle) * 8);
          ctx.stroke();
        }
      }
    }

    if (state.mode === "Color") {
      const start =
        clamp(settings.roiDepth - settings.roiHeight / 2, 0.02, 1) * RADIUS;
      const end =
        clamp(settings.roiDepth + settings.roiHeight / 2, 0.02, 1) * RADIUS;
      const left =
        clamp(settings.roiLateral - settings.roiWidth, -1, 1) * halfAngle;
      const right =
        clamp(settings.roiLateral + settings.roiWidth, -1, 1) * halfAngle;
      ctx.strokeStyle = "rgba(106,203,205,.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(APEX_X, APEX_Y, start, Math.PI / 2 - right, Math.PI / 2 - left);
      ctx.lineTo(APEX_X + Math.sin(left) * end, APEX_Y + Math.cos(left) * end);
      ctx.arc(
        APEX_X,
        APEX_Y,
        end,
        Math.PI / 2 - left,
        Math.PI / 2 - right,
        true,
      );
      ctx.closePath();
      ctx.stroke();
      const gradient = ctx.createLinearGradient(0, 65, 0, 200);
      const zeroPosition = clamp(0.5 + settings.baseline, 0.01, 0.99);
      gradient.addColorStop(0, "#ffbc39");
      gradient.addColorStop(Math.max(0, zeroPosition - 0.025), "#a81b20");
      gradient.addColorStop(zeroPosition, "#111722");
      gradient.addColorStop(Math.min(1, zeroPosition + 0.025), "#052d80");
      gradient.addColorStop(1, "#157bff");
      ctx.fillStyle = gradient;
      ctx.fillRect(W - 47, 65, 12, 135);
      ctx.fillStyle = "#b2c4ca";
      ctx.textAlign = "right";
      ctx.fillText(
        `+${((1 + settings.baseline * 2) * nyquist * 100).toFixed(0)}`,
        W - 30,
        57,
      );
      ctx.fillText(
        `${((-1 + settings.baseline * 2) * nyquist * 100).toFixed(0)}`,
        W - 30,
        215,
      );
      ctx.fillText("cm/s", W - 30, 233);
    }

    ctx.fillStyle = "#bad0d5";
    ctx.font = "12px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.fillText(
      `${state.view}  •  ${state.mode === "B" ? "2D" : state.mode}`,
      24,
      28,
    );
    ctx.fillStyle = "#718892";
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillText(
      `F ${settings.frequency.toFixed(1)} MHz  /  G ${settings.gain}  /  DR ${settings.dynamicRange}`,
      24,
      H - 19,
    );
    ctx.textAlign = "right";
    ctx.fillText(`${settings.depth.toFixed(0)} cm`, W - 22, H - 19);
    if (frozen) {
      ctx.fillStyle = "#f2ca75";
      ctx.fillText("FROZEN", W - 24, 28);
    }
    if (quality < 0.15) {
      ctx.fillStyle = "rgba(3,6,8,.72)";
      ctx.fillRect(155, H / 2 - 32, 410, 64);
      ctx.fillStyle = "#bac6ce";
      ctx.textAlign = "center";
      ctx.font = "16px sans-serif";
      ctx.fillText("پنجرهٔ آکوستیک مناسب نیست", W / 2, H / 2 + 5);
    }
  }, [state, phase, frozen]);

  function chooseGate(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!onGateChange || state.mode === "CW") return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) * W) / box.width - APEX_X;
    const y = ((event.clientY - box.top) * H) / box.height - APEX_Y;
    const angle = Math.atan2(x, y);
    const half = (state.settings.sectorWidth * DEG) / 2;
    const depth = (Math.hypot(x, y) / RADIUS) * state.settings.depth;
    if (y > 0 && Math.abs(angle) <= half && depth <= state.settings.depth) {
      onGateChange(
        clamp(depth, 1, state.settings.depth),
        clamp(angle / half, -1, 1),
      );
    }
  }

  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      data-testid="ultrasound-canvas"
      aria-label={`تصویر اکو مدل‌شده در نمای ${state.view} و حالت ${state.mode}`}
      role="img"
      onPointerDown={chooseGate}
      style={{
        display: "block",
        width: "100%",
        height: "auto",
        background: "#030608",
        touchAction: "none",
      }}
    />
  );
}

export default EchoDisplay;
