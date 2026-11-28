/// <reference types="vite/client" />
import { useEffect, useRef, useState } from "react";
import type { Scenario, View } from "../sim/types";
import manifest from "../../research/media/manifest.json";

export interface ReferencePlayerProps {
  view: View;
  scenario: Scenario;
  frozen: boolean;
  /** Cumulative signed frame-step count; changes seek the selected recording. */
  frameStep: number;
}

const normalFiles: Record<View, string> = {
  PLAX: "plax-normal.webm",
  PSAX: "psax-papillary-normal.webm",
  A4C: "a4c-normal.webm",
};

/** Keep case identity explicit: no normal clip masquerades as MR or AS. */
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

function CinePlayer({
  asset,
  frozen,
  frameStep,
}: Omit<ReferencePlayerProps, "view" | "scenario"> & {
  asset: ReferenceAsset;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const previousStep = useRef(frameStep);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(asset.duration_seconds ?? 0);
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [wantPlay, setWantPlay] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const fpsParts = (asset.frame_rate ?? "1/1").split("/").map(Number);
  const fps = fpsParts[0] / (fpsParts[1] || 1);
  const frameCount = Math.max(
    1,
    Math.round((asset.duration_seconds ?? duration) * fps),
  );
  const lastFrameTime = (frameCount - 1) / fps;
  const url = `${import.meta.env.BASE_URL}media/${asset.path.split("/").pop()}`;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (frozen || !wantPlay || !loaded) {
      video.pause();
      return;
    }
    let active = true;
    void video
      .play()
      .then(() => {
        if (active) setBlocked(false);
      })
      .catch(() => {
        if (active) setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [frozen, wantPlay, loaded]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate, loaded]);

  useEffect(() => {
    const delta = frameStep - previousStep.current;
    previousStep.current = frameStep;
    const video = videoRef.current;
    if (!video || !loaded || !delta) return;
    video.pause();
    // Use a point inside the frame to avoid millisecond timestamp boundaries.
    const index = Math.max(
      0,
      Math.min(frameCount - 1, Math.round(video.currentTime * fps) + delta),
    );
    video.currentTime = Math.min((index + 0.1) / fps, duration - 0.001);
    setTime(video.currentTime);
  }, [frameStep, loaded, fps, frameCount, duration]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !("requestVideoFrameCallback" in video)) return;
    let callback = 0;
    let lastUpdate = -1;
    let active = true;
    const update: VideoFrameRequestCallback = (_now, metadata) => {
      if (!active) return;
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
  }, []);

  function seek(value: number) {
    const video = videoRef.current;
    if (!video || !loaded || !Number.isFinite(value)) return;
    video.currentTime = Math.max(0, Math.min(value, lastFrameTime));
    setTime(video.currentTime);
  }

  return (
    <section
      className="reference-player"
      data-testid="reference-player"
      aria-label="فیلم مرجع واقعی"
    >
      <div className="reference-video-shell">
        <video
          ref={videoRef}
          src={url}
          muted
          loop
          playsInline
          preload="auto"
          aria-label={`فیلم واقعی ${asset.view}، ${asset.mode}`}
          data-testid="reference-video"
          onLoadedMetadata={(event) => {
            const actual = event.currentTarget.duration;
            if (Number.isFinite(actual)) setDuration(actual);
          }}
          onLoadedData={() => {
            setLoaded(true);
            setFailed(false);
          }}
          onError={() => {
            setFailed(true);
            setLoaded(false);
          }}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onSeeked={(event) => setTime(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        {!loaded && !failed && (
          <p className="reference-loading" role="status">
            در حال بارگذاری فیلم محلی…
          </p>
        )}
        {failed && (
          <div className="reference-error" role="alert">
            <p>
              فیلم مرجع بارگذاری نشد. اتصال یا پشتیبانی مرورگر از WebM را بررسی
              کنید.
            </p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                videoRef.current?.load();
              }}
            >
              تلاش دوباره
            </button>
          </div>
        )}
      </div>
      <div className="reference-controls">
        <button
          type="button"
          disabled={frozen || !loaded}
          onClick={() => {
            setBlocked(false);
            if (playing) setWantPlay(false);
            else {
              setWantPlay(true);
              // A direct gesture also resumes browsers that rejected autoplay.
              void videoRef.current?.play().catch(() => setBlocked(true));
            }
          }}
        >
          {playing && !frozen ? "توقف فیلم" : "پخش فیلم"}
        </button>
        <label>
          سرعت پخش مستقل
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
            disabled={!loaded}
            onChange={(event) => seek(Number(event.target.value))}
          />
        </label>
        {frozen && (
          <span role="status">
            فیلم متوقف است؛ می‌توانید فریم‌ها را مرور کنید.
          </span>
        )}
        {blocked && !frozen && (
          <span role="status">برای شروع فیلم، دکمهٔ پخش را بزنید.</span>
        )}
      </div>
      <div className="reference-meta">
        <strong>
          {asset.view} · {asset.mode} ·{" "}
          {asset.clinical_context === "normal"
            ? "مرجع طبیعی"
            : "نمونهٔ پاتولوژیک: شکاف دریچه و نارسایی میترال"}
        </strong>
        <p>
          این فیلم ضبط‌شده زمان و تنظیمات خودش را دارد. حرکت پروب، ضربان مدل و
          تنظیمات شبیه‌ساز، داده‌های بیمار را تغییر نمی‌دهند.
        </p>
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
        <small>
          بایت‌های فیلم اصلی حفظ شده‌اند. رنگ داپلر، جریان ثبت‌شده را نشان
          می‌دهد؛ فشار نیست. سایر کلیپ‌ها به همین بیمار تعلق ندارند.
        </small>
      </div>
    </section>
  );
}

export function ReferencePlayer({
  view,
  scenario,
  frozen,
  frameStep,
}: ReferencePlayerProps) {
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
          برای این سناریو از مدل آموزشی استفاده کنید یا نمای دیگری را انتخاب
          کنید. فیلم طبیعی جایگزین این بیمار نمی‌شود.
        </p>
      </section>
    );
  return (
    <CinePlayer
      key={asset.path}
      asset={asset}
      frozen={frozen}
      frameStep={frameStep}
    />
  );
}

export default ReferencePlayer;
