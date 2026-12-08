// Peressutti et al., Zenodo 30999. One recorded acoustic window with eight
// ordered cardiac phases. Metaspatial axes were resampled with fixed endpoints.
const [width, height, depth] = [160, 144, 144];
const spacingMm: [number, number, number] = [
  (223 * 0.77979) / (width - 1),
  (207 * 0.76845) / (height - 1),
  (207 * 0.67786) / (depth - 1),
];

export const VOLUME_STUDY = {
  name: "حجم ثبت‌شدهٔ بطن چپ",
  sourceUrl: "https://doi.org/10.5281/zenodo.30999",
  frameCount: 8,
  dimensions: [width, height, depth] as const,
  spacingMm,
  depthMm: 207 * 0.67786,
  frameIntervalMs: null, // The fourth axis is a phase index, without measured time in ms.
};

export interface EchoVolume {
  // One byte per voxel, ordered X (fastest), then depth Z, then elevation Y.
  frames: Uint8Array[];
}

export interface VolumePose {
  rotation: number;
  tilt: number;
  rock: number;
  lateralMm: number;
  elevationMm: number;
  gain?: number;
}

let cached: EchoVolume | undefined;

function decodePhase(index: number, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(
      () => fail(new Error("Volume transfer timed out")),
      60000,
    );
    function cleanup() {
      clearTimeout(timeout);
      signal.removeEventListener("abort", cancel);
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
    }
    function fail(error: unknown) {
      cleanup();
      reject(error);
    }
    function cancel() {
      fail(new DOMException("Volume load cancelled", "AbortError"));
    }
    if (signal.aborted) {
      cancel();
      return;
    }
    signal.addEventListener("abort", cancel, { once: true });
    image.onerror = () => fail(new Error("Volume phase could not be decoded"));
    image.onload = () => {
      const canvas = document.createElement("canvas");
      try {
        const cols = 12;
        if (
          image.naturalWidth !== cols * width ||
          image.naturalHeight !== (height / cols) * depth
        ) {
          throw new Error("Unexpected volume atlas dimensions");
        }
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw new Error("Volume atlas canvas unavailable");
        ctx.drawImage(image, 0, 0);
        const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const voxels = new Uint8Array(width * height * depth);
        let output = 0;
        for (let y = 0; y < height; y++) {
          const tile =
            ((y % cols) * width + Math.floor(y / cols) * depth * canvas.width) *
            4;
          for (let z = 0; z < depth; z++) {
            let input = tile + z * canvas.width * 4;
            for (let x = 0; x < width; x++, input += 4)
              voxels[output++] = rgba[input];
          }
        }
        cleanup();
        resolve(voxels);
      } catch (error) {
        fail(error);
      } finally {
        // WebKit retains a canvas backing store until it is explicitly resized.
        canvas.width = canvas.height = 0;
      }
    };
    image.src = `${import.meta.env.BASE_URL}volume/vol-a-aw1-p${String(index).padStart(2, "0")}.jpg`;
  });
}

export async function loadEchoVolume(
  signal?: AbortSignal,
  onFirstPhase?: (volume: EchoVolume) => void,
): Promise<EchoVolume> {
  if (signal?.aborted)
    throw new DOMException("Volume load cancelled", "AbortError");
  if (cached) return cached;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const frames = [await decodePhase(0, controller.signal)];
    onFirstPhase?.({ frames: [frames[0]] });
    // Limit simultaneous network requests and full RGBA decode buffers on mobile.
    let next = 1;
    async function worker() {
      while (next < VOLUME_STUDY.frameCount) {
        const index = next++;
        frames[index] = await decodePhase(index, controller.signal);
      }
    }
    await Promise.all([worker(), worker()]);
    cached = { frames };
    return cached;
  } finally {
    cancel();
    signal?.removeEventListener("abort", cancel);
  }
}

// Calibrate distance along the slice from the virtual probe position. The
// lateral and axial dimensions share one physical scale for every canvas size.
export function volumeDisplayScale(widthPx: number, heightPx: number) {
  const mmPerPixel = Math.max(
    ((width - 1) * spacingMm[0]) / Math.max(1, widthPx - 1),
    VOLUME_STUDY.depthMm / Math.max(1, heightPx - 1),
  );
  const topPx = Math.max(
    0,
    (heightPx - 1 - VOLUME_STUDY.depthMm / mmPerPixel) / 2,
  );
  return { mmPerPixel, topPx };
}

// Probe axes are defined in physical millimetres. Rotate about the acquisition
// axis, fan through neighbouring planes, then rock within the resulting plane.
// Samples beyond the recorded field remain black; no new anatomy is generated.
export function renderVolumeSlice(
  volume: EchoVolume,
  target: ImageData,
  frameIndex: number,
  pose: VolumePose,
): void {
  const frame =
    volume.frames[
      Math.min(volume.frames.length - 1, Math.max(0, Math.floor(frameIndex)))
    ];
  const radians = Math.PI / 180;
  const rotation = pose.rotation * radians,
    tilt = pose.tilt * radians,
    rock = pose.rock * radians;
  const sr = Math.sin(rotation),
    cr = Math.cos(rotation),
    st = Math.sin(tilt),
    ct = Math.cos(tilt);
  const sk = Math.sin(rock),
    ck = Math.cos(rock);
  const [sx, sy, sz] = spacingMm;
  const { mmPerPixel: mm, topPx: margin } = volumeDisplayScale(
    target.width,
    target.height,
  );
  const ux = ((ck * cr + sk * sr * st) * mm) / sx;
  const uy = ((ck * sr - sk * cr * st) * mm) / sy;
  const uz = (-sk * ct * mm) / sz;
  const dx = ((sk * cr - ck * sr * st) * mm) / sx;
  const dy = ((sk * sr + ck * cr * st) * mm) / sy;
  const dz = (ck * ct * mm) / sz;
  const halfWidth = (target.width - 1) / 2;
  // Estimate the probe origin from the centre of the first nonempty acquired depth slice.
  const apexX = (108.5 * 0.77979) / sx;
  const apexY = (103.5 * 0.76845) / sy;
  let rowX =
    apexX +
    (cr * pose.lateralMm - sr * pose.elevationMm) / sx -
    halfWidth * ux -
    margin * dx;
  let rowY =
    apexY +
    (sr * pose.lateralMm + cr * pose.elevationMm) / sy -
    halfWidth * uy -
    margin * dy;
  let rowZ = -halfWidth * uz - margin * dz;
  const gain = Math.pow(
    2,
    (Math.min(100, Math.max(0, pose.gain ?? 50)) - 50) / 40,
  );
  const pixels = target.data;
  const yStride = width * depth;
  let out = 0;
  for (
    let row = 0;
    row < target.height;
    row++, rowX += dx, rowY += dy, rowZ += dz
  ) {
    let x = rowX,
      y = rowY,
      z = rowZ;
    for (let col = 0; col < target.width; col++, x += ux, y += uy, z += uz) {
      let intensity = 0;
      if (
        frame &&
        x >= 0 &&
        y >= 0 &&
        z >= 0 &&
        x < width - 1 &&
        y < height - 1 &&
        z < depth - 1
      ) {
        const ix = x | 0,
          iy = y | 0,
          iz = z | 0;
        const fx = x - ix,
          fy = y - iy,
          fz = z - iz;
        const a = ix + iz * width + iy * yStride,
          b = a + yStride;
        const near0 = frame[a] + fx * (frame[a + 1] - frame[a]);
        const near1 =
          frame[a + width] + fx * (frame[a + width + 1] - frame[a + width]);
        const far0 = frame[b] + fx * (frame[b + 1] - frame[b]);
        const far1 =
          frame[b + width] + fx * (frame[b + width + 1] - frame[b + width]);
        const near = near0 + fz * (near1 - near0),
          far = far0 + fz * (far1 - far0);
        intensity = (near + fy * (far - near)) * gain;
      }
      pixels[out] = pixels[out + 1] = pixels[out + 2] = intensity;
      pixels[out + 3] = 255;
      out += 4;
    }
  }
}
