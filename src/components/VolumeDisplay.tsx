import { useEffect, useRef, useState } from "react";
import type { Probe } from "../sim/types";
import {
  loadEchoVolume,
  renderVolumeSlice,
  volumeDisplayScale,
  VOLUME_STUDY,
} from "../sim/volume";
import type { EchoVolume } from "../sim/volume";
import "./volume-display.css";

interface Props {
  probe: Probe;
  onProbeChange: (probe: Probe) => void;
}

const width = 320;
const height = 288;
// Each recorded phase is displayed for the same interval. The study does not
// supply a heart rate or measured inter-frame times.
const teachingInterval = 125;

export function VolumeDisplay({ probe, onProbeChange }: Props) {
  const section = useRef<HTMLElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const pixels = useRef<ImageData | null>(null);
  const drag = useRef<{ startX: number; rotation: number } | null>(null);
  const [volume, setVolume] = useState<EchoVolume | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [visible, setVisible] = useState(!document.hidden);
  const count = VOLUME_STUDY.frameCount;
  const complete = volume?.frames.length === count;

  useEffect(() => {
    const controller = new AbortController();
    const show = (part: EchoVolume) => {
      if (!controller.signal.aborted) setVolume(part);
    };
    loadEchoVolume(controller.signal, show).then(show, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    let inView = true;
    const update = () => setVisible(inView && !document.hidden);
    const observer =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(([entry]) => {
            inView = entry.isIntersecting;
            update();
          })
        : undefined;
    if (section.current) observer?.observe(section.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  useEffect(() => {
    if (!complete || !playing || !visible) return;
    const id = window.setInterval(
      () => setFrame((value) => (value + 1) % count),
      teachingInterval,
    );
    return () => window.clearInterval(id);
  }, [complete, playing, visible, count]);

  useEffect(() => {
    if (!volume || !visible || !surface.current) return;
    const ctx = surface.current.getContext("2d");
    if (!ctx) return;
    // Coalesce pointer events and frame advances before sampling the volume.
    const draw = requestAnimationFrame(() => {
      const image =
        pixels.current ?? (pixels.current = ctx.createImageData(width, height));
      renderVolumeSlice(volume, image, frame, {
        rotation: probe.rotation,
        tilt: probe.tilt,
        rock: probe.rock,
        lateralMm: probe.x * 10,
        elevationMm: probe.y * 10,
      });
      ctx.putImageData(image, 0, 0);
      const { mmPerPixel, topPx } = volumeDisplayScale(width, height);
      ctx.font = "9px monospace";
      ctx.direction = "ltr";
      ctx.textAlign = "right";
      ctx.fillStyle = "#b5c5c6";
      for (let mm = 0; mm <= VOLUME_STUDY.depthMm; mm += 10) {
        const y = Math.round(topPx + mm / mmPerPixel);
        const numbered = mm % 20 === 0;
        ctx.fillRect(width - (numbered ? 7 : 4), y, numbered ? 6 : 3, 1);
        if (numbered)
          ctx.fillText(mm === 0 ? "0 cm" : String(mm / 10), width - 10, y + 3);
      }
    });
    return () => cancelAnimationFrame(draw);
  }, [volume, frame, probe, visible]);

  const rotate = (degrees: number) =>
    onProbeChange({
      ...probe,
      rotation: Math.max(-90, Math.min(90, Math.round(degrees))),
    });

  return (
    <section
      ref={section}
      className="volume-display"
      aria-label="برش حجمی واقعی"
    >
      <div className="volume-field" aria-busy={!volume && !failed}>
        {volume ? (
          <div
            role="slider"
            aria-label="چرخش برش روی تصویر"
            aria-valuemin={-90}
            aria-valuemax={90}
            aria-valuenow={probe.rotation}
            aria-valuetext={`${probe.rotation} درجه`}
            tabIndex={0}
            className="volume-plane"
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              rotate(probe.rotation + (event.key === "ArrowRight" ? 2 : -2));
            }}
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              drag.current = {
                startX: event.clientX,
                rotation: probe.rotation,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!drag.current || !event.isPrimary) return;
              const delta = event.clientX - drag.current.startX;
              rotate(
                drag.current.rotation +
                  (delta / event.currentTarget.clientWidth) * 150,
              );
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <canvas
              ref={surface}
              width={width}
              height={height}
              data-testid="volume-canvas"
              aria-label="برش دوبعدی از شدت بافت در حجم ثبت‌شدهٔ قلب"
            />
          </div>
        ) : !failed ? (
          <p role="status">در حال بارگیری حجم واقعی قلب…</p>
        ) : null}
        {failed && (
          <div role="alert">
            <p>
              {volume
                ? "برخی فازها بارگیری نشدند. برش فاز اول در دسترس است."
                : "دادهٔ حجمی بارگیری نشد. اتصال را بررسی کنید و دوباره تلاش کنید."}
            </p>
            <button
              type="button"
              onClick={() => {
                setFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              تلاش دوباره
            </button>
          </div>
        )}
        {volume && !complete && !failed && (
          <p role="status">فاز اول آماده است. در حال بارگیری فازهای بعدی…</p>
        )}
      </div>
      <div className="volume-transport">
        <button
          type="button"
          disabled={!complete}
          onClick={() => setPlaying(!playing)}
        >
          {playing && complete ? "توقف پخش حجمی" : "پخش فازهای حجمی"}
        </button>
        <label>
          فاز ثبت‌شده
          <input
            type="range"
            dir="ltr"
            min={0}
            max={count - 1}
            step={1}
            value={frame}
            disabled={!complete}
            onChange={(event) => {
              setPlaying(false);
              setFrame(Number(event.target.value));
            }}
          />
        </label>
        <output dir="ltr">
          {frame + 1} / {count}
        </output>
      </div>
      <div className="volume-notes">
        <p>
          با کشیدن افقی روی تصویر، برش را بچرخانید. شیب و جای پروب را از پنل
          پروب تنظیم کنید. بیرون از حجم ثبت‌شده، تصویر سیاه است.
        </p>
        <details>
          <summary>منبع حجم و زمان پخش</summary>
          <p>
            برش‌ها از اکوی حجمی یک داوطلب در مجموعهٔ Peressutti و همکاران بازسازی
            می‌شوند. فازها با فاصلهٔ زمانی آموزشی پخش می‌شوند. زمان واقعی هر فاز
            در دادهٔ منتشرشده مشخص نشده است.
          </p>
          <a href={VOLUME_STUDY.sourceUrl} target="_blank" rel="noreferrer">
            مجموعهٔ داده در Zenodo · CC0
          </a>
        </details>
      </div>
    </section>
  );
}
