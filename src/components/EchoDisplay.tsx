import { useEffect, useRef, useState } from "react";
import type { SimState } from "../sim/types";
import { viewQuality } from "../sim/anatomy";
import { effectivePrf, nyquistVelocity } from "../sim/physics";
import {
  createRasterWorkspace,
  renderUltrasound,
  nextRasterWidth,
  targetRasterWidth,
} from "../sim/texture";
import type { RasterWorkspace } from "../sim/texture";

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

// Gate/cursor/sweep changes only alter overlays. They need no new B-mode
// sampling; a frozen, unchanged tissue frame reuses its prepared raster.
function imageKey(state: SimState, phase: number, frozen: boolean) {
  const { settings: s, probe: p } = state;
  const key: (number | string | boolean)[] = [
    state.view,
    state.scenario,
    state.source,
    phase,
    p.x,
    p.y,
    p.rotation,
    p.tilt,
    p.rock,
    p.contact,
    s.depth,
    s.gain,
    s.dynamicRange,
    s.frequency,
    s.focus,
    s.sectorWidth,
    ...s.tgc,
  ];
  if (state.mode === "Color")
    key.push(
      "Color",
      frozen,
      s.roiLateral,
      s.roiDepth,
      s.roiWidth,
      s.roiHeight,
      s.prf,
      s.baseline,
      s.wallFilter,
      s.invert,
      s.colorGain,
      s.persistence,
    );
  return key.join(",");
}

export function EchoDisplay({
  state,
  phase,
  frozen,
  onGateChange,
}: EchoDisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const workspaceRef = useRef<RasterWorkspace | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);
  const lastImageKey = useRef("");
  const lastState = useRef<SimState | null>(null);
  const lastDraw = useRef(0);
  const lastPhase = useRef<number | null>(null);
  const visible = useRef(true);
  const displayWidth = useRef(W);
  const qualityBudget = useRef({ target: 0, width: 336, meanMs: 0, frames: 0 });
  const [surfaceRevision, refreshSurface] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const refresh = () => {
      lastDraw.current = 0;
      refreshSurface((value) => value + 1);
    };
    const visibilityChanged = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    const intersection =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((entries) => {
            const next = entries[0]?.isIntersecting ?? true;
            if (next !== visible.current) {
              visible.current = next;
              if (next) refresh();
            }
          });
    const resize =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            const width = entries[0]?.contentRect.width ?? canvas.clientWidth;
            if (Math.abs(width - displayWidth.current) > 1) {
              displayWidth.current = width;
              refresh();
            }
          });
    displayWidth.current = canvas.clientWidth || W;
    intersection?.observe(canvas);
    resize?.observe(canvas);
    return () => {
      intersection?.disconnect();
      resize?.disconnect();
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (
      !canvas ||
      document.hidden ||
      !visible.current ||
      displayWidth.current <= 0
    )
      return;
    const now = performance.now();
    if (!frozen && lastState.current === state && now - lastDraw.current < 30)
      return;
    const delta =
      lastPhase.current === null
        ? 0
        : (((phase - lastPhase.current) % 1) + 1) % 1;
    const clearPersistence =
      lastState.current !== state || frozen || delta > 0.15;
    lastPhase.current = phase;
    lastState.current = state;
    lastDraw.current = now;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.direction = "ltr";
    const raster = offscreenRef.current ?? document.createElement("canvas");
    offscreenRef.current = raster;
    const budget = qualityBudget.current;
    const target = targetRasterWidth(displayWidth.current);
    if (budget.target !== target) {
      budget.target = target;
      budget.width = target;
      budget.frames = 0;
      budget.meanMs = 0;
    }
    const rw = budget.width,
      rh = Math.round((rw * H) / W);
    if (!workspaceRef.current || workspaceRef.current.width !== rw) {
      workspaceRef.current = createRasterWorkspace(rw, rh);
      raster.width = rw;
      raster.height = rh;
      imageDataRef.current = null;
      lastImageKey.current = "";
    }
    const rctx = raster.getContext("2d");
    if (!rctx) return;
    const key = `${rw}:${imageKey(state, phase, frozen)}`;
    if (key !== lastImageKey.current) {
      const start = performance.now();
      const pixels = renderUltrasound(
        state,
        phase,
        workspaceRef.current,
        clearPersistence,
      );
      const image = imageDataRef.current ?? rctx.createImageData(rw, rh);
      imageDataRef.current = image;
      image.data.set(pixels);
      rctx.putImageData(image, 0, 0);
      lastImageKey.current = key;
      const elapsed = performance.now() - start;
      budget.meanMs = budget.frames
        ? budget.meanMs * 0.85 + elapsed * 0.15
        : elapsed;
      budget.frames++;
      if (
        !frozen &&
        ((budget.frames >= 8 && budget.meanMs > 28) || budget.frames >= 45)
      ) {
        budget.width = nextRasterWidth(budget.width, target, budget.meanMs);
        budget.frames = 0;
      }
    }
    const quality = viewQuality(state);
    const settings = state.settings;
    const halfAngle = (settings.sectorWidth * DEG) / 2;
    const pxScale = RADIUS / settings.depth;
    const prf = effectivePrf(settings.prf, settings.depth);
    const nyquist = nyquistVelocity(prf, settings.frequency);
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
  }, [state, phase, frozen, surfaceRevision]);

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
