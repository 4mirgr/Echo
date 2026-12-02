import { getPlane, sampleAnatomy, viewQuality } from "./anatomy";
import { aliasFrequency, effectivePrf, nyquistVelocity } from "./physics";
import type { SimState, Vec3 } from "./types";

const WIDTH = 720;
const HEIGHT = 520;
const APEX_X = WIDTH / 2;
const APEX_Y = 30;
const RADIUS = HEIGHT - 70;
const clamp = (n: number, low: number, high: number) =>
  Math.min(high, Math.max(low, n));
const LEVELS = [192, 240, 288, 336, 384];

export function targetRasterWidth(cssWidth: number): number {
  const desired = clamp(cssWidth * 0.5, LEVELS[0], LEVELS[LEVELS.length - 1]);
  return LEVELS.find((width) => width >= desired) ?? LEVELS[LEVELS.length - 1];
}

/** Called after a settling period by the component, not on every slow frame. */
export function nextRasterWidth(
  current: number,
  target: number,
  meanFrameMs: number,
): number {
  const level = Math.max(0, LEVELS.indexOf(current));
  if (current > target || meanFrameMs > 28)
    return LEVELS[Math.max(0, level - 1)];
  if (meanFrameMs < 14 && current < target)
    return Math.min(target, LEVELS[Math.min(LEVELS.length - 1, level + 1)]);
  return current;
}

function hash(x: number, y: number, z: number) {
  let n =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(z, 2147483629);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function volumeNoise(x: number, y: number, z: number): number {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  const fx = x - ix,
    fy = y - iy,
    fz = z - iz;
  const a = fx * fx * (3 - 2 * fx),
    b = fy * fy * (3 - 2 * fy),
    c = fz * fz * (3 - 2 * fz);
  const lo =
    (hash(ix, iy, iz) * (1 - a) + hash(ix + 1, iy, iz) * a) * (1 - b) +
    (hash(ix, iy + 1, iz) * (1 - a) + hash(ix + 1, iy + 1, iz) * a) * b;
  const hi =
    (hash(ix, iy, iz + 1) * (1 - a) + hash(ix + 1, iy, iz + 1) * a) * (1 - b) +
    (hash(ix, iy + 1, iz + 1) * (1 - a) + hash(ix + 1, iy + 1, iz + 1) * a) * b;
  return lo * (1 - c) + hi * c;
}

/**
 * A seeded 3-D scattering field: the same anatomical location keeps the same
 * texture across scan planes, viewport sizes and freeze/scrub. This is a
 * correlated envelope approximation, not RF interference or a wave solver.
 */
export function tissueSpeckle(point: Vec3, frequencyMHz: number): number {
  const fine = clamp(frequencyMHz, 1, 6) * 2.8;
  const scatter = volumeNoise(
    point[0] * fine,
    point[1] * fine,
    point[2] * fine,
  );
  const rayleigh = Math.sqrt(-2 * Math.log(Math.max(0.004, scatter))) / 1.55;
  const tissue = volumeNoise(
    point[0] * 1.6 + 13,
    point[1] * 1.25 - 7,
    point[2] * 1.8 + 5,
  );
  return (0.38 + rayleigh * 0.62) * (0.34 + tissue * 0.66);
}

interface SectorGrid {
  key: string;
  indices: Uint32Array;
  depth: Float32Array;
  angle: Float32Array;
  sine: Float32Array;
  cosine: Float32Array;
  along: Float32Array;
  across: Float32Array;
}

export interface RasterWorkspace {
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  echo: Float32Array;
  luminance: Float32Array;
  colors: Float32Array;
  worldX: Float32Array;
  worldY: Float32Array;
  worldZ: Float32Array;
  scatter: Float32Array;
  sensitivity: Float32Array;
  spread: Float32Array;
  transfer: Float32Array;
  grid?: SectorGrid;
  worldKey: string;
  sensitivityKey: string;
  transferKey: number;
  lastColor: boolean;
}

export function createRasterWorkspace(
  width: number,
  height: number,
): RasterWorkspace {
  const count = width * height;
  return {
    width,
    height,
    pixels: new Uint8ClampedArray(count * 4),
    echo: new Float32Array(count),
    luminance: new Float32Array(count),
    colors: new Float32Array(count),
    worldX: new Float32Array(count),
    worldY: new Float32Array(count),
    worldZ: new Float32Array(count),
    scatter: new Float32Array(count),
    sensitivity: new Float32Array(count),
    spread: new Float32Array(count),
    transfer: new Float32Array(4096),
    worldKey: "",
    sensitivityKey: "",
    transferKey: -1,
    lastColor: false,
  };
}

function sectorGrid(state: SimState, workspace: RasterWorkspace): SectorGrid {
  const { width, height } = workspace;
  const key = [
    width,
    height,
    state.settings.depth,
    state.settings.sectorWidth,
  ].join(",");
  if (workspace.grid?.key === key) return workspace.grid;
  const indices: number[] = [],
    depth: number[] = [],
    angle: number[] = [];
  const sine: number[] = [],
    cosine: number[] = [],
    along: number[] = [],
    across: number[] = [];
  const half = (state.settings.sectorWidth * Math.PI) / 360;
  const pixelsPerCm = RADIUS / state.settings.depth;
  for (let py = 0; py < height; py++) {
    const y = ((py + 0.5) * HEIGHT) / height - APEX_Y;
    if (y <= 0) continue;
    for (let px = 0; px < width; px++) {
      const x = ((px + 0.5) * WIDTH) / width - APEX_X;
      const radius = Math.hypot(x, y),
        theta = Math.atan2(x, y);
      if (radius > RADIUS || Math.abs(theta) > half) continue;
      indices.push(py * width + px);
      depth.push(radius / pixelsPerCm);
      angle.push(theta);
      sine.push(x / radius);
      cosine.push(y / radius);
      along.push(y / pixelsPerCm);
      across.push(x / pixelsPerCm);
    }
  }
  const grid: SectorGrid = {
    key,
    indices: Uint32Array.from(indices),
    depth: Float32Array.from(depth),
    angle: Float32Array.from(angle),
    sine: Float32Array.from(sine),
    cosine: Float32Array.from(cosine),
    along: Float32Array.from(along),
    across: Float32Array.from(across),
  };
  workspace.grid = grid;
  workspace.worldKey = "";
  workspace.sensitivityKey = "";
  workspace.echo.fill(0);
  workspace.luminance.fill(0);
  workspace.colors.fill(0);
  return grid;
}

function prepareFields(
  state: SimState,
  workspace: RasterWorkspace,
  grid: SectorGrid,
) {
  const { settings: s, probe: p } = state;
  const worldKey = [
    grid.key,
    state.view,
    p.x,
    p.y,
    p.rotation,
    p.tilt,
    p.rock,
    s.frequency,
  ].join(",");
  if (worldKey !== workspace.worldKey) {
    const plane = getPlane(state);
    const point: Vec3 = [0, 0, 0];
    for (let k = 0; k < grid.indices.length; k++) {
      const i = grid.indices[k],
        along = grid.along[k],
        across = grid.across[k];
      point[0] =
        plane.origin[0] + plane.forward[0] * along + plane.right[0] * across;
      point[1] =
        plane.origin[1] + plane.forward[1] * along + plane.right[1] * across;
      point[2] =
        plane.origin[2] + plane.forward[2] * along + plane.right[2] * across;
      workspace.worldX[i] = point[0];
      workspace.worldY[i] = point[1];
      workspace.worldZ[i] = point[2];
      workspace.scatter[i] = tissueSpeckle(point, s.frequency);
    }
    workspace.worldKey = worldKey;
  }
  const sensitivityKey = [
    grid.key,
    s.frequency,
    s.focus,
    s.gain,
    ...s.tgc,
  ].join(",");
  if (workspace.sensitivityKey !== sensitivityKey) {
    for (let k = 0; k < grid.indices.length; k++) {
      const i = grid.indices[k],
        depth = grid.depth[k];
      const t = clamp((depth / s.depth) * 2, 0, 2),
        segment = Math.min(1, Math.floor(t));
      const gain = Math.pow(
        10,
        (s.tgc[segment] * (1 - (t - segment)) +
          s.tgc[segment + 1] * (t - segment) -
          50) /
          65,
      );
      const attenuation = Math.exp(-depth * s.frequency * 0.018);
      const focus = 0.86 + 0.14 * Math.exp(-((depth - s.focus) ** 2) / 12);
      workspace.sensitivity[i] = gain * attenuation * focus * (s.gain / 52);
      workspace.spread[i] = clamp(
        0.26 * (3 / s.frequency) * (1 + Math.abs(depth - s.focus) / 5),
        0.12,
        0.78,
      );
    }
    workspace.sensitivityKey = sensitivityKey;
  }
  if (workspace.transferKey !== s.dynamicRange) {
    const gamma = 1.6 - (s.dynamicRange - 40) / 110;
    for (let i = 0; i < workspace.transfer.length; i++) {
      workspace.transfer[i] =
        238 *
        Math.pow(
          clamp(Math.log1p((i / 1024) * 32) / Math.log(33), 0, 1),
          gamma,
        );
    }
    workspace.transferKey = s.dynamicRange;
  }
}

/** Render the same modeled anatomy into a reusable buffer. Source recordings never enter this path. */
export function renderUltrasound(
  state: SimState,
  phase: number,
  workspace: RasterWorkspace,
  clearPersistence = false,
): Uint8ClampedArray {
  const grid = sectorGrid(state, workspace);
  prepareFields(state, workspace, grid);
  const { pixels, echo, luminance, colors, width, height } = workspace;
  pixels.fill(0);
  const quality = viewQuality(state),
    settings = state.settings;
  const isColor = state.mode === "Color";
  if (clearPersistence || workspace.lastColor !== isColor) colors.fill(0);
  workspace.lastColor = isColor;
  const plane = isColor ? getPlane(state) : undefined;
  const point: Vec3 = [0, 0, 0];
  const half = (settings.sectorWidth * Math.PI) / 360;
  const prf = isColor ? effectivePrf(settings.prf, settings.depth) : 0;
  const nyquist = isColor ? nyquistVelocity(prf, settings.frequency) : 0;
  const retain = clamp(settings.persistence / 100, 0, 0.88);

  for (let k = 0; k < grid.indices.length; k++) {
    const i = grid.indices[k];
    point[0] = workspace.worldX[i];
    point[1] = workspace.worldY[i];
    point[2] = workspace.worldZ[i];
    const sample = sampleAnatomy(point, phase, state.scenario);
    echo[i] = sample.echo;
    const suppression = sample.echo < 0.04 ? 0.25 : 1;
    const signal =
      Math.max(0, sample.echo) *
      suppression *
      workspace.scatter[i] *
      workspace.sensitivity[i] *
      quality;
    const transferIndex = clamp(
      Math.round(signal * 1024),
      0,
      workspace.transfer.length - 1,
    );
    luminance[i] =
      workspace.transfer[transferIndex] * (sample.echo > 0.82 ? 1.12 : 1);
    if (quality < 0.12) luminance[i] *= 0.15;
    if (!isColor || !plane) continue;
    const angle = grid.angle[k],
      depth = grid.depth[k];
    const inRoi =
      Math.abs(angle / half - settings.roiLateral) < settings.roiWidth &&
      Math.abs(depth / settings.depth - settings.roiDepth) <
        settings.roiHeight / 2;
    let normalized = 0;
    if (inRoi && quality > 0.15) {
      const dx = -(
        plane.forward[0] * grid.cosine[k] +
        plane.right[0] * grid.sine[k]
      );
      const dy = -(
        plane.forward[1] * grid.cosine[k] +
        plane.right[1] * grid.sine[k]
      );
      const dz = -(
        plane.forward[2] * grid.cosine[k] +
        plane.right[2] * grid.sine[k]
      );
      const velocity =
        sample.flow[0] * dx + sample.flow[1] * dy + sample.flow[2] * dz;
      if (Math.abs(velocity) > settings.wallFilter / 100) {
        const shift =
          (2 *
            settings.frequency *
            1e6 *
            velocity *
            (settings.invert ? -1 : 1)) /
          1540;
        normalized =
          (aliasFrequency(shift, prf, settings.baseline) * 1540) /
          (2 * settings.frequency * 1e6) /
          Math.max(nyquist, 0.001);
      }
    }
    colors[i] = inRoi ? normalized * (1 - retain) + colors[i] * retain : 0;
  }

  // Local sampled echo gradients approximate interface incidence. Diffuse
  // scattering remains at oblique walls; only boundary response is modulated.
  // No separate two-dimensional chamber outline is painted onto the image.
  for (let k = 0; k < grid.indices.length; k++) {
    const i = grid.indices[k],
      x = i % width,
      y = Math.floor(i / width);
    if (x < 2 || x >= width - 2 || y < 1 || y >= height - 1 || echo[i] < 0.1)
      continue;
    const gx = echo[i + 1] - echo[i - 1],
      gy = echo[i + width] - echo[i - width];
    const magnitude = Math.hypot(gx, gy);
    if (magnitude > 0.055) {
      const incidence =
        Math.abs(gx * grid.sine[k] + gy * grid.cosine[k]) / magnitude;
      luminance[i] *= 0.6 + 0.4 * incidence * incidence;
    }
  }

  // Depth/frequency-dependent lateral point-spread response; reusable scalar
  // buffers make B-mode cheaper than three redundant RGB convolution passes.
  for (let k = 0; k < grid.indices.length; k++) {
    const i = grid.indices[k],
      x = i % width;
    const spread = x > 1 && x < width - 2 ? workspace.spread[i] : 0;
    const gray =
      spread > 0
        ? luminance[i] * (1 - spread) +
          (luminance[i - 1] + luminance[i + 1]) * spread * 0.4 +
          (luminance[i - 2] + luminance[i + 2]) * spread * 0.1
        : luminance[i];
    const offset = i * 4;
    pixels[offset] = gray;
    pixels[offset + 1] = gray;
    pixels[offset + 2] = gray;
    pixels[offset + 3] = 255;
    if (!isColor || quality <= 0.15 || echo[i] >= 0.45) continue;
    const v = colors[i],
      strength = clamp((Math.abs(v) * settings.colorGain) / 58, 0, 1);
    if (strength <= 0.025) continue;
    const amount = 0.8 * clamp(settings.colorGain / 60, 0, 1);
    const texture = 0.7 + clamp(workspace.scatter[i], 0, 1) * 0.3;
    const c = strength * 220 * texture;
    pixels[offset] = gray * (1 - amount) + (v > 0 ? 72 + c : c * 0.08) * amount;
    pixels[offset + 1] =
      gray * (1 - amount) + (strength > 0.78 ? c * 0.75 : c * 0.12) * amount;
    pixels[offset + 2] =
      gray * (1 - amount) + (v < 0 ? 90 + c : c * 0.08) * amount;
  }
  return pixels;
}
