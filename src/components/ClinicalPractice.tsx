import { useState } from "react";
import { Navigation, RotateCcw, Target } from "lucide-react";
import { initialState, type Probe } from "../sim/types";
import {
  planeStudies,
  windows,
  type RecordedPose,
  matchRecordedPlane,
} from "../sim/recorded-windows";
import { SettingSlider } from "./ControlsPanel";

export function RecordedGuide({
  pose,
  match,
}: {
  pose: RecordedPose;
  match: ReturnType<typeof matchRecordedPlane>;
}) {
  const [filename, setFilename] = useState("a2c-normal.webm");
  const target = planeStudies.find((study) => study.filename === filename)!;
  const plane = target.plane!;
  const reached = match.acquired && match.nearest.filename === filename;
  return (
    <section className="panel recorded-guide">
      <h2>
        <Target size={17} /> تمرین پیدا کردن نما
      </h2>
      <label htmlFor="plane-goal">نمای هدف</label>
      <select
        id="plane-goal"
        value={filename}
        onChange={(e) => setFilename(e.target.value)}
      >
        {planeStudies.map((study) => (
          <option key={study.filename} value={study.filename}>
            {study.title}
          </option>
        ))}
      </select>
      <p>
        پروب را روی پنجرهٔ <b>{windows[plane.window].label}</b> قرار بده و
        کنترل‌های پروب را به زاویه‌های زیر نزدیک کن.
      </p>
      <dl>
        <div>
          <dt>چرخش</dt>
          <dd>{plane.rotation}°</dd>
        </div>
        <div>
          <dt>شیب</dt>
          <dd>{plane.tilt}°</dd>
        </div>
        <div>
          <dt>گهواره‌ای</dt>
          <dd>0°</dd>
        </div>
      </dl>
      <p role="status">
        {reached
          ? "نمای هدف پیدا شد."
          : pose.window !== plane.window
            ? "ابتدا پنجرهٔ هدف را روی نقشه یا از دکمه‌های پروب انتخاب کن."
            : "تماس پروب را حفظ کن و وضعیت آن را تنظیم کن."}
      </p>
      <small>
        زاویه‌ها نسبت به وضعیت شروع همین تمرین تعریف شده‌اند. فیلم‌های هر نما
        مستقل‌اند و برای زاویه‌های بین آن‌ها تصویری ثبت نشده است.
      </small>
    </section>
  );
}

export function VolumeProbeControls({
  probe,
  onChange,
}: {
  probe: Probe;
  onChange: (p: Probe) => void;
}) {
  const slider = (
    key: keyof Probe,
    label: string,
    ariaLabel: string,
    min: number,
    max: number,
    unit: string,
    step = 1,
  ) => (
    <SettingSlider
      label={label}
      ariaLabel={ariaLabel}
      min={min}
      max={max}
      step={step}
      unit={unit}
      value={probe[key]}
      onChange={(value) => onChange({ ...probe, [key]: value })}
    />
  );
  return (
    <section className="probe-panel" aria-label="تنظیم برش حجمی">
      <div className="panel-heading">
        <span className="panel-heading-title">
          <Navigation size={17} /> موقعیت برش در حجم
        </span>
      </div>
      <div className="probe-slider-grid">
        {slider("x", "جابجایی افقی", "Probe X", -1.5, 1.5, "cm", 0.1)}
        {slider("y", "جابجایی عمودی", "Probe Y", -1.5, 1.5, "cm", 0.1)}
        {slider("rotation", "چرخش", "Rotation", -90, 90, "°")}
        {slider("tilt", "شیب", "Tilt", -25, 25, "°")}
        {slider("rock", "گهواره‌ای", "Rock", -25, 25, "°")}
      </div>
      <button
        className="probe-reset"
        aria-label="Reset probe"
        onClick={() => onChange(initialState().probe)}
      >
        <RotateCcw size={13} /> بازگشت به برش آغازین
      </button>
    </section>
  );
}
