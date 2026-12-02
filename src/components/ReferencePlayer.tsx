/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";
import type { Scenario, View } from "../sim/types";
import manifest from "../../research/media/manifest.json";
import "./reference-player.css";

export interface ReferencePlayerProps {
  view: View;
  scenario: Scenario;
}

const normalFiles: Record<View, string> = {
  PLAX: "plax-normal.webm",
  PSAX: "psax-papillary-normal.webm",
  A4C: "a4c-normal.webm",
};

/** A recorded case is never replaced with an unrelated normal recording. */
export function getReferenceAsset(view: View, scenario: Scenario) {
  const filename =
    scenario === "normal"
      ? normalFiles[view]
      : scenario === "mr" && view === "PLAX"
        ? "plax-color-mr.webm"
        : undefined;
  return filename
    ? manifest.assets.find(
        (asset) => asset.path === `research/media/${filename}`,
      )
    : undefined;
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
  const [failed, setFailed] = useState(false);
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
  const [format, setFormat] = useState<"webm" | "mp4">(() =>
    document.createElement("video").canPlayType('video/webm; codecs="vp8"')
      ? "webm"
      : "mp4",
  );
  const [retry, setRetry] = useState(0);
  const fpsParts = (asset.frame_rate ?? "1/1").split("/").map(Number);
  const fps = fpsParts[0] / (fpsParts[1] || 1);
  const frameCount = Math.max(
    1,
    Math.round((asset.duration_seconds ?? duration) * fps),
  );
  const lastFrameTime = (frameCount - 1) / fps;
  const fallbackPath = asset.fallback_path;
  const posterPath = asset.poster_path;
  const sourcePath =
    format === "mp4" && fallbackPath ? fallbackPath : asset.path;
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
        if (
          active &&
          error?.name !== "AbortError" &&
          error?.name !== "NotSupportedError"
        )
          setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [activated, paused, format, retry, failed]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, format, retry, activated]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activated || !("requestVideoFrameCallback" in video)) return;
    let callback = 0;
    let lastUpdate = -1;
    let active = true;
    const update: VideoFrameRequestCallback = (_now, metadata) => {
      if (!active) return;
      presentedTime.current = metadata.mediaTime;
      if (Math.abs(metadata.mediaTime - lastUpdate) > 0.08) {
        lastUpdate = metadata.mediaTime;
        setTime(metadata.mediaTime);
      }
      callback = video.requestVideoFrameCallback(update);
    };
    callback = video.requestVideoFrameCallback(update);
    return () => {
      active = false;
      video.cancelVideoFrameCallback(callback);
    };
  }, [activated, format, retry]);

  function seekFrame(index: number) {
    const video = videoRef.current;
    if (!video || !loaded || !Number.isFinite(index)) return;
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
      if (activated) void video?.play().catch(() => setBlocked(true));
    }
  }

  function handleFailure(video: HTMLVideoElement) {
    if (video !== videoRef.current) return;
    pendingSeek.current = Number.isFinite(video.currentTime)
      ? video.currentTime
      : 0;
    setLoaded(false);
    setPlaying(false);
    setBuffering(false);
    if (format === "webm" && fallbackPath) setFormat("mp4");
    else setFailed(true);
  }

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
      <div
        className="reference-video-shell"
        aria-busy={activated && !loaded && !failed}
      >
        <video
          key={`${format}-${retry}`}
          ref={videoRef}
          src={activated ? url : undefined}
          poster={activated && !posterFailed ? poster : undefined}
          muted
          loop
          playsInline
          preload="metadata"
          width={asset.width}
          height={asset.height}
          hidden={failed}
          aria-label={`فیلم واقعی ${asset.view}، ${asset.mode}`}
          data-testid="reference-video"
          onLoadedMetadata={(event) => {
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
            setFailed(false);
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
        {activated && !loaded && !failed && (
          <p className="reference-loading" role="status">
            {format === "mp4"
              ? "در حال بارگذاری فیلم سازگار…"
              : "در حال بارگذاری فیلم واقعی…"}
          </p>
        )}
        {failed && (
          <div className="reference-error" role="alert">
            <p>
              پخش فیلم برقرار نشد.
              {poster && !posterFailed
                ? " تصویر ثابت همان فیلم نمایش داده شده است."
                : " دوباره تلاش کنید."}
            </p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setBlocked(false);
                setRetry((value) => value + 1);
              }}
            >
              تلاش دوباره
            </button>
            {fallbackPath && (
              <a href={mediaUrl(fallbackPath)} target="_blank" rel="noreferrer">
                باز کردن فیلم در مرورگر
              </a>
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
          disabled={!loaded || failed}
          aria-label="فریم قبلی فیلم واقعی"
          onClick={() => stepFrame(-1)}
        >
          فریم قبلی
        </button>
        <button
          type="button"
          disabled={!loaded || failed}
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
            disabled={!loaded || failed}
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
              CC BY-SA 3.0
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

export function ReferencePlayer({ view, scenario }: ReferencePlayerProps) {
  const asset = getReferenceAsset(view, scenario);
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
