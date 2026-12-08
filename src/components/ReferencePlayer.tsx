/// <reference types="vite/client" />
import { useCallback, useEffect, useRef, useState } from "react";
import { pathnameIsHostedEcho, siteAccountClient } from "../sim/site-account";
import type { Scenario, View } from "../sim/types";
import manifest from "../../research/media/manifest.json";
import "./reference-player.css";

export interface ReferencePlayerProps {
  view: View;
  scenario: Scenario;
  filename?: string;
}

const normalFiles: Record<View, string> = {
  PLAX: "plax-normal.webm",
  PSAX: "psax-papillary-normal.webm",
  A4C: "a4c-normal.webm",
};

export function getReferenceAssetByFilename(filename: string) {
  return manifest.assets.find(
    (asset) =>
      asset.path === `research/media/${filename}` &&
      asset.path.endsWith(".webm"),
  );
}

/** A recorded case is never replaced with an unrelated normal recording. */
export function getReferenceAsset(view: View, scenario: Scenario) {
  const filename =
    scenario === "normal"
      ? normalFiles[view]
      : scenario === "mr" && view === "PLAX"
        ? "plax-color-mr.webm"
        : undefined;
  return filename ? getReferenceAssetByFilename(filename) : undefined;
}

type ReferenceAsset = NonNullable<ReturnType<typeof getReferenceAsset>>;
const mediaUrl = (path: string) =>
  `${import.meta.env.BASE_URL}media/${path.split("/").pop()}`;

function CinePlayer({ asset }: { asset: ReferenceAsset }) {
  const wrapper = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const pendingSeek = useRef(0);
  const presentedTime = useRef(0);
  const [activated, setActivated] = useState(
    () => !("IntersectionObserver" in window),
  );
  const [loaded, setLoaded] = useState(false);
  const [hasMetadata, setHasMetadata] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(asset.duration_seconds ?? 0);
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [paused, setPaused] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [sources] = useState(() => {
    const mp4 = asset.fallback_path;
    if (!mp4) return [asset.path];
    // Our fast-start H.264 encodes are smaller than the originals. Keep both
    // paths even when the decoder reports only one: capability hints can lie.
    const decoded = document
      .createElement("video")
      .canPlayType('video/mp4; codecs="avc1.42E01F"');
    return decoded ? [mp4, asset.path] : [asset.path, mp4];
  });
  const [sourceIndex, setSourceIndex] = useState(0);
  const [retry, setRetry] = useState(0);
  const failed = sourceIndex >= sources.length;
  const handled = useRef<HTMLVideoElement | null>(null);
  const renewed = useRef(false);
  const retrySources = useCallback(() => {
    setSessionExpired(false);
    setPosterFailed(false);
    setSourceIndex(0);
    setBlocked(false);
    setRetry((value) => value + 1);
  }, []);
  const fpsParts = (asset.frame_rate ?? "1/1").split("/").map(Number);
  const fps = fpsParts[0] / (fpsParts[1] || 1);
  const frameCount = Math.max(
    1,
    Math.round((asset.duration_seconds ?? duration) * fps),
  );
  const lastFrameTime = (frameCount - 1) / fps;
  const fallbackPath = asset.fallback_path;
  const posterPath = asset.poster_path;
  const sourcePath = sources[Math.min(sourceIndex, sources.length - 1)];
  const url = mediaUrl(sourcePath);
  const poster = posterPath ? mediaUrl(posterPath) : undefined;

  useEffect(() => {
    if (activated || !wrapper.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActivated(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px" },
    );
    observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, [activated]);

  const handleFailure = useCallback((video: HTMLVideoElement) => {
    // The error event, play promise, and a stalled request can all report
    // the same failure. A source may advance only once per video element.
    if (video !== videoRef.current || handled.current === video) return;
    handled.current = video;
    if (video.currentTime > 0) pendingSeek.current = video.currentTime;
    setLoaded(false);
    setHasMetadata(false);
    setPlaying(false);
    setBuffering(false);
    setBlocked(false);
    setSourceIndex((index) => index + 1);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activated || failed) return;
    let timer: number | undefined;
    function observeProgress() {
      window.clearTimeout(timer);
      if (!video || document.hidden) return;
      if (
        video.paused &&
        !video.seeking &&
        (video.readyState >= video.HAVE_CURRENT_DATA ||
          (paused && video.readyState >= video.HAVE_METADATA))
      )
        return; // Mobile data-saving policies may defer the first frame until Play.
      timer = window.setTimeout(() => handleFailure(video), 15000);
    }
    const events = [
      "progress",
      "loadedmetadata",
      "loadeddata",
      "playing",
      "play",
      "timeupdate",
      "pause",
      "seeking",
      "seeked",
    ];
    events.forEach((name) => video.addEventListener(name, observeProgress));
    document.addEventListener("visibilitychange", observeProgress);
    observeProgress();
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) =>
        video.removeEventListener(name, observeProgress),
      );
      document.removeEventListener("visibilitychange", observeProgress);
      // A detached media element can keep decoding or fetching its old source.
      if (!video.isConnected) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [activated, sourceIndex, retry, failed, paused, handleFailure]);

  useEffect(() => {
    if (!failed || !pathnameIsHostedEcho(window.location.pathname)) return;
    const target = new URL(url, document.baseURI);
    if (target.origin !== location.origin) return;
    const controller = new AbortController();
    // Native media errors hide the HTTP status. Show the sign-in action only
    // when the mounted site's protected asset confirms the session expired.
    void fetch(target, {
      method: "HEAD",
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (controller.signal.aborted || response.status !== 401) return;
        if (!renewed.current) {
          renewed.current = true;
          const account = await siteAccountClient.getSession();
          if (controller.signal.aborted) return;
          if (account) {
            retrySources();
            return;
          }
        }
        setSessionExpired(true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [failed, url, retrySources]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activated || failed) return;
    if (paused) {
      video.pause();
      return;
    }
    let active = true;
    void video
      .play()
      .then(() => {
        if (active) setBlocked(false);
      })
      .catch((error) => {
        if (!active || error?.name === "AbortError") return;
        if (error?.name === "NotSupportedError") handleFailure(video);
        else if (error?.name === "NotAllowedError") setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [activated, paused, sourceIndex, retry, failed, handleFailure]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, sourceIndex, retry, activated]);

  useEffect(() => {
    const video = videoRef.current;
    if (
      !video ||
      !activated ||
      failed ||
      !("requestVideoFrameCallback" in video)
    )
      return;
    let callback = 0;
    let active = true;
    const update: VideoFrameRequestCallback = (_now, metadata) => {
      if (!active) return;
      presentedTime.current = metadata.mediaTime;
      callback = video.requestVideoFrameCallback(update);
    };
    callback = video.requestVideoFrameCallback(update);
    return () => {
      active = false;
      video.cancelVideoFrameCallback(callback);
    };
  }, [activated, sourceIndex, retry, failed]);

  function seekFrame(index: number) {
    const video = videoRef.current;
    if (!video || !hasMetadata || !Number.isFinite(index)) return;
    setPaused(true);
    video.pause();
    const frame = Math.max(0, Math.min(frameCount - 1, Math.round(index)));
    // Seek inside the frame instead of onto a rounded container timestamp.
    video.currentTime = Math.min((frame + 0.1) / fps, duration - 0.001);
    presentedTime.current = frame / fps;
    setTime(video.currentTime);
  }

  function stepFrame(delta: number) {
    const video = videoRef.current;
    const index =
      typeof video?.requestVideoFrameCallback === "function"
        ? Math.round(presentedTime.current * fps)
        : Math.floor((video?.currentTime ?? time) * fps + 0.06);
    seekFrame(index + delta);
  }

  function playOrPause() {
    setBlocked(false);
    setActivated(true);
    const video = videoRef.current;
    if (playing) {
      setPaused(true);
      video?.pause();
    } else {
      setPaused(false);
      // Retain a direct user-gesture play path when autoplay was denied.
      if (activated && video)
        void video.play().catch((error) => {
          if (video !== videoRef.current || error?.name === "AbortError")
            return;
          if (error?.name === "NotSupportedError") handleFailure(video);
          else if (error?.name === "NotAllowedError") setBlocked(true);
        });
    }
  }

  const waitingForFrame =
    activated && !failed && !loaded && !(paused && hasMetadata);
  const title = `${asset.view} · ${asset.mode}`;
  const caseLabel =
    asset.clinical_context === "normal"
      ? "مرجع طبیعی"
      : "شکاف دریچه و نارسایی میترال";
  return (
    <section
      ref={wrapper}
      className="reference-player"
      data-testid="reference-player"
      aria-label="فیلم مرجع واقعی"
    >
      <div className="reference-cine-heading">
        <strong dir="ltr">{title}</strong>
        <span>{caseLabel}</span>
      </div>
      <div className="reference-video-shell" aria-busy={waitingForFrame}>
        <video
          key={`${sourceIndex}-${retry}`}
          ref={videoRef}
          src={activated && !failed ? url : undefined}
          poster={activated && !posterFailed ? poster : undefined}
          muted
          loop
          playsInline
          preload={activated ? "auto" : "none"}
          width={asset.width}
          height={asset.height}
          hidden={failed}
          aria-label={`فیلم واقعی ${asset.view}، ${asset.mode}`}
          data-testid="reference-video"
          onLoadedMetadata={(event) => {
            setHasMetadata(true);
            const actual = event.currentTarget.duration;
            if (Number.isFinite(actual)) {
              setDuration(actual);
              if (pendingSeek.current > 0) {
                event.currentTarget.currentTime = Math.min(
                  pendingSeek.current,
                  Math.max(0, actual - 0.001),
                );
                pendingSeek.current = 0;
              }
            }
          }}
          onLoadedData={() => {
            setLoaded(true);
            setBuffering(false);
          }}
          onError={(event) => handleFailure(event.currentTarget)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onSeeked={(event) => {
            presentedTime.current = event.currentTarget.currentTime;
            setTime(event.currentTarget.currentTime);
          }}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => {
            setBuffering(false);
            setPlaying(true);
            setBlocked(false);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        {failed && poster && !posterFailed && (
          <img
            className="reference-failed-poster"
            src={poster}
            width={asset.width}
            height={asset.height}
            loading="lazy"
            decoding="async"
            alt={`فریم صفر از فیلم واقعی ${asset.view}؛ تصویر ثابت است`}
            onError={() => setPosterFailed(true)}
          />
        )}
        {waitingForFrame && (
          <p className="reference-loading" role="status">
            {sourceIndex > 0
              ? "در حال بارگذاری فیلم سازگار…"
              : "در حال بارگذاری فیلم واقعی…"}
          </p>
        )}
        {failed && (
          <div className="reference-error" role="alert">
            <p>
              {sessionExpired
                ? "برای دسترسی به فیلم، دوباره وارد حساب سایت شوید."
                : "پخش فیلم برقرار نشد."}
              {!sessionExpired && poster && !posterFailed
                ? " تصویر ثابت همان فیلم نمایش داده شده است."
                : ""}
            </p>
            <button
              type="button"
              onClick={() => {
                renewed.current = false;
                retrySources();
              }}
            >
              تلاش دوباره
            </button>
            {sessionExpired ? (
              <a href="/pages/account.html?next=%2Fecho%2F">
                ورود دوباره به حساب سایت
              </a>
            ) : (
              fallbackPath && (
                <a
                  href={mediaUrl(fallbackPath)}
                  target="_blank"
                  rel="noreferrer"
                >
                  باز کردن فیلم در مرورگر
                </a>
              )
            )}
          </div>
        )}
      </div>
      <div className="reference-controls" aria-label="کنترل مستقل فیلم واقعی">
        <button
          className="reference-play"
          type="button"
          disabled={failed}
          aria-label={playing ? "توقف فیلم واقعی" : "پخش فیلم واقعی"}
          onClick={playOrPause}
        >
          {playing ? "توقف فیلم" : "پخش فیلم"}
        </button>
        <button
          type="button"
          disabled={!hasMetadata || failed}
          aria-label="فریم قبلی فیلم واقعی"
          onClick={() => stepFrame(-1)}
        >
          فریم قبلی
        </button>
        <button
          type="button"
          disabled={!hasMetadata || failed}
          aria-label="فریم بعدی فیلم واقعی"
          onClick={() => stepFrame(1)}
        >
          فریم بعدی
        </button>
        <label>
          سرعت پخش
          <select
            aria-label="سرعت پخش فیلم واقعی"
            value={rate}
            onChange={(event) => setRate(Number(event.target.value))}
          >
            <option value={0.25}>0.25×</option>
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={1.5}>1.5×</option>
            <option value={2}>2×</option>
          </select>
        </label>
        <output aria-label="زمان فیلم واقعی" dir="ltr">
          {time.toFixed(2)} / {duration.toFixed(2)} s
        </output>
        <label className="reference-timeline">
          مرور فریم‌های فیلم
          <input
            type="range"
            aria-label="مرور فیلم واقعی"
            min={0}
            max={lastFrameTime}
            step={1 / fps}
            value={Math.min(time, lastFrameTime)}
            disabled={!hasMetadata || failed}
            onChange={(event) => seekFrame(Number(event.target.value) * fps)}
          />
        </label>
        {blocked && (
          <span className="reference-playback-message" role="status">
            برای شروع فیلم، دکمهٔ پخش را بزنید.
          </span>
        )}
        {buffering && loaded && (
          <span className="reference-playback-message" role="status">
            در انتظار ادامهٔ فیلم…
          </span>
        )}
      </div>
      <div className="reference-meta">
        <p>
          فیلم ضبط‌شدهٔ واقعی؛ تصویر و زمان مستقل از مدل آموزشی است. حرکت پروب و
          تنظیمات دستگاه، داده‌های این بیمار را تغییر نمی‌دهند.
        </p>
        <details>
          <summary>منبع و مجوز فیلم</summary>
          <p dir="auto">
            {asset.author} ·{" "}
            <a href={asset.file_page} target="_blank" rel="noreferrer">
              منبع اصلی
            </a>{" "}
            ·{" "}
            <a href={asset.license_url} target="_blank" rel="noreferrer">
              {asset.license.replace("CC-", "CC ").replace(/-(\d)/, " $1")}
            </a>
          </p>
          <p>
            اصل WebM حفظ شده است. نسخهٔ MP4 فقط تبدیل قالب و تصویر ثابت، فریم صفر
            همان ضبط است. رنگ داپلر نشان‌دهندهٔ جریان ثبت‌شده است؛ فشار نیست.
          </p>
        </details>
      </div>
    </section>
  );
}

export function ReferencePlayer({
  view,
  scenario,
  filename,
}: ReferencePlayerProps) {
  const asset = filename
    ? getReferenceAssetByFilename(filename)
    : getReferenceAsset(view, scenario);
  if (!asset)
    return (
      <section
        className="reference-empty"
        role="status"
        aria-label="فیلم مرجع موجود نیست"
      >
        <strong>فیلم مرجع منطبق موجود نیست</strong>
        <p>
          برای {view} در سناریوی{" "}
          {scenario === "as" ? "تنگی آئورت" : "نارسایی میترال"} فیلم دارای مجوز
          و منطبق در این مجموعه نداریم.
        </p>
        <p>
          نمای دیگری انتخاب کنید یا مدل آموزشی را باز کنید. فیلم طبیعی جایگزین
          این بیمار نمی‌شود.
        </p>
      </section>
    );
  return <CinePlayer key={asset.path} asset={asset} />;
}

export default ReferencePlayer;
