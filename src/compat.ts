/** Gate the interactive workstation by capabilities, without browser sniffing. */
export function missingRuntimeFeatures(): string[] {
  const missing: string[] = [];
  const require = (available: boolean, name: string) => {
    if (!available) missing.push(name);
  };
  require(typeof window.requestAnimationFrame === "function", "animation");
  require(typeof window.matchMedia === "function", "media queries");
  require(typeof window.PointerEvent === "function", "pointer events");
  require(typeof window.fetch === "function", "fetch");
  require(typeof window.AbortController === "function", "abort controller");
  require(typeof window.TextDecoder === "function", "text decoder");
  require(typeof window.ReadableStream === "function", "response streams");
  require(typeof Blob.prototype.text === "function", "file text");
  require(typeof URL.createObjectURL === "function", "file downloads");
  require(typeof Object.entries === "function", "object entries");
  let canvas = false;
  try {
    canvas = !!document.createElement("canvas").getContext("2d");
  } catch {
    // Privacy policies or a disabled graphics context can also deny canvas.
  }
  require(canvas, "canvas 2D");
  return missing;
}

export function showCompatibilityFallback(message: string): void {
  const fallback = document.getElementById("compatibility-fallback");
  if (fallback) fallback.hidden = false;
  const status = document.getElementById("compatibility-status");
  if (status) status.textContent = message;
}

/** Without scripts the link opens the browser's native file viewer instead. */
export function enableFallbackPlayer(): void {
  const link = document.getElementById("compatibility-play");
  const shell = document.getElementById("compatibility-player");
  if (!(link instanceof HTMLAnchorElement) || !shell) return;
  link.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    event.preventDefault();
    const video = document.createElement("video");
    const webm = document.getElementById("compatibility-webm");
    video.controls = true;
    video.playsInline = true;
    video.preload = "none";
    video.setAttribute("aria-label", "کلیپ واقعی چهارحفره‌ای؛ نمایشگر ساده");
    const poster = shell.querySelector("img");
    if (poster) video.poster = poster.src;
    // Let the native player advance to the next file when a format is
    // advertised by the browser but the first response cannot be decoded.
    for (const [url, type] of [
      [link.href, "video/mp4"],
      [webm instanceof HTMLAnchorElement ? webm.href : "", "video/webm"],
    ]) {
      if (!url) continue;
      const source = document.createElement("source");
      source.src = url;
      source.type = type;
      video.appendChild(source);
    }
    shell.textContent = "";
    shell.appendChild(video);
    const play = () => {
      const playback = video.play();
      // Native controls and the direct file links remain usable when
      // platform autoplay policy requires another tap.
      if (playback && typeof playback.catch === "function")
        void playback.catch(() => {});
    };
    if (webm instanceof HTMLAnchorElement) {
      // Some mobile players go idle before reading metadata and never emit
      // error, so their native <source> iteration never reaches the next URL.
      let timer = 0;
      const arm = () => {
        clearTimeout(timer);
        timer = window.setTimeout(() => {
          stop();
          if (video.readyState >= 2 || video.currentSrc === webm.href) return;
          video.src = webm.href;
          video.preload = "auto";
          play();
        }, 15_000);
      };
      const stop = () => {
        clearTimeout(timer);
        video.removeEventListener("progress", arm);
        video.removeEventListener("loadeddata", stop);
      };
      video.addEventListener("progress", arm);
      video.addEventListener("loadeddata", stop);
      arm();
    }
    // A user selected the film. Initializing the page alone never fetches it.
    play();
  });
}

/** AbortSignal.timeout is newer than our browser floor. Keep the timer local. */
export function requestDeadline(milliseconds: number): {
  signal: AbortSignal;
  dispose: () => void;
} {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), milliseconds);
  return {
    signal: controller.signal,
    dispose: () => globalThis.clearTimeout(timer),
  };
}
