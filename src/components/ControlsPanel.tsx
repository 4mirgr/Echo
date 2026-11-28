import { useId } from "react";
import { SlidersHorizontal, Waves, ScanLine, Crosshair } from "lucide-react";
import type { Settings, SimState } from "../sim/types";
import "./panels.css";

interface SliderProps {
  label: string;
  ariaLabel: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  multiplier?: number;
  onChange: (value: number) => void;
}

export function SettingSlider({
  label,
  ariaLabel,
  value,
  min,
  max,
  step = 1,
  unit = "",
  disabled,
  multiplier = 1,
  onChange,
}: SliderProps) {
  const id = useId();
  const displayStep = step * multiplier;
  const precision = displayStep < 0.1 ? 2 : displayStep < 1 ? 1 : 0;
  const safeValue = Math.min(max, Math.max(min, value));
  const fill = ((safeValue - min) / Math.max(1e-6, max - min)) * 100;
  return (
    <div className={`workstation-range${disabled ? " is-disabled" : ""}`}>
      <div className="range-caption">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} dir="ltr">
          {(safeValue * multiplier).toFixed(precision)} <span>{unit}</span>
        </output>
      </div>
      <input
        id={id}
        aria-label={ariaLabel}
        type="range"
        min={min}
        max={max}
        step={step}
        value={safeValue}
        disabled={disabled}
        style={{
          background: `linear-gradient(to right, var(--accent, #59dcc3) ${fill}%, #2b3542 ${fill}%)`,
        }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

export interface ControlsPanelProps {
  state: SimState;
  onChange: (settings: Settings) => void;
  disabled?: boolean;
}

export function ControlsPanel({
  state,
  onChange,
  disabled = false,
}: ControlsPanelProps) {
  const { settings: s, mode } = state;
  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    const next = { ...s, [key]: value };
    if (key === "depth") {
      next.sampleDepth = Math.min(next.sampleDepth, next.depth);
      next.focus = Math.min(next.focus, next.depth);
    }
    onChange(next);
  };
  const range = (
    label: string,
    ariaLabel: string,
    key: keyof Settings,
    min: number,
    max: number,
    unit = "",
    step = 1,
    multiplier = 1,
  ) => (
    <SettingSlider
      key={key}
      label={label}
      ariaLabel={ariaLabel}
      value={s[key] as number}
      min={min}
      max={max}
      unit={unit}
      step={step}
      multiplier={multiplier}
      disabled={disabled}
      onChange={(v) => update(key, v as never)}
    />
  );
  const pulsed = mode === "PW" || mode === "TDI";
  const spectral = pulsed || mode === "CW";
  return (
    <section className="controls-panel" aria-label="تنظیمات دستگاه">
      <div className="panel-heading">
        <span className="panel-heading-title">
          <SlidersHorizontal size={17} />
          تنظیمات دستگاه
        </span>
        <span className="panel-caption" dir="ltr">
          {mode === "B" ? "2D / B" : mode}
        </span>
      </div>
      {disabled && (
        <p className="panel-source-note">
          در کلیپ واقعی، تنظیمات برداشت ثابت‌اند. برای تمرین تنظیمات، مدل تعاملی
          را انتخاب کنید.
        </p>
      )}
      <div className="controls-scroll">
        <div className="control-section">
          <div className="control-section-label">
            <ScanLine size={13} />
            <span>تصویر و نفوذ</span>
            <small>IMAGING</small>
          </div>
          {range("عمق تصویر", "Depth", "depth", 8, 24, "cm", 0.5)}
          {range(
            spectral ? "بهرهٔ طیف و تصویر" : "بهرهٔ تصویر",
            "Gain",
            "gain",
            0,
            100,
            "%",
          )}
          {range("فرکانس پروب", "Frequency", "frequency", 1.5, 5, "MHz", 0.1)}
          <details className="advanced-controls">
            <summary>
              تنظیمات تکمیلی تصویر <span>+</span>
            </summary>
            {range(
              "دامنهٔ دینامیکی",
              "Dynamic range",
              "dynamicRange",
              40,
              90,
              "dB",
            )}
            {range("عمق فوکوس", "Focus", "focus", 3, s.depth, "cm", 0.5)}
            {range("عرض سکتور", "Sector width", "sectorWidth", 40, 90, "°")}
            <div className="tgc-title">
              <span>جبران بهره با عمق</span>
              <small>TGC</small>
            </div>
            {s.tgc.map((value, index) => (
              <SettingSlider
                key={index}
                label={["نزدیک", "میانی", "دور"][index]}
                ariaLabel={`TGC ${index + 1}`}
                value={value}
                min={0}
                max={100}
                unit="%"
                disabled={disabled}
                onChange={(v) => {
                  const tgc: Settings["tgc"] = [...s.tgc];
                  tgc[index] = v;
                  update("tgc", tgc);
                }}
              />
            ))}
          </details>
        </div>
        {(mode === "Color" || pulsed) && (
          <div className="control-section">
            <div className="control-section-label">
              <Waves size={13} />
              <span>داپلر پالسی</span>
              <small>DOPPLER</small>
            </div>
            {range("نرخ تکرار پالس", "PRF", "prf", 500, 12000, "Hz", 100)}
            {range("خط پایه", "Baseline", "baseline", -0.45, 0.45, "", 0.05)}
            {range(
              "فیلتر دیواره",
              "Wall filter",
              "wallFilter",
              0,
              mode === "TDI" ? 5 : 30,
              "cm/s",
              mode === "TDI" ? 0.1 : 1,
            )}
            {mode === "Color" && (
              <>
                {range("بهرهٔ رنگ", "Color gain", "colorGain", 0, 100, "%")}
                {range(
                  "ماندگاری رنگ",
                  "Persistence",
                  "persistence",
                  0,
                  80,
                  "%",
                )}
                <details className="advanced-controls">
                  <summary>
                    محدودهٔ نمونه‌برداری رنگ <span>+</span>
                  </summary>
                  {range(
                    "مرکز افقی محدوده",
                    "ROI lateral",
                    "roiLateral",
                    -0.8,
                    0.8,
                    "%",
                    0.02,
                    100,
                  )}
                  {range(
                    "عمق مرکز محدوده",
                    "ROI depth",
                    "roiDepth",
                    0.2,
                    0.85,
                    "%",
                    0.01,
                    100,
                  )}
                  {range(
                    "عرض محدوده",
                    "ROI width",
                    "roiWidth",
                    0.1,
                    1,
                    "%",
                    0.02,
                    100,
                  )}
                  {range(
                    "ارتفاع محدوده",
                    "ROI height",
                    "roiHeight",
                    0.1,
                    0.8,
                    "%",
                    0.02,
                    100,
                  )}
                </details>
              </>
            )}
          </div>
        )}
        {pulsed && (
          <div className="control-section">
            <div className="control-section-label">
              <Crosshair size={13} />
              <span>حجم نمونه‌برداری</span>
              <small>GATE</small>
            </div>
            {range(
              "عمق نمونه",
              "Gate depth",
              "sampleDepth",
              3,
              s.depth,
              "cm",
              0.1,
            )}
            {range("اندازهٔ نمونه", "Gate size", "sampleWidth", 1, 12, "mm")}
            {range(
              "جهت خط نمونه",
              "Gate lateral",
              "gateLateral",
              -0.8,
              0.8,
              "",
              0.02,
            )}
            <p className="control-hint">
              برای جابه‌جایی نمونه می‌توانید روی تصویر اکو کلیک کنید.
            </p>
          </div>
        )}
        {mode === "CW" && (
          <div className="control-section">
            <div className="control-section-label">
              <Waves size={13} />
              <span>داپلر پیوسته</span>
              <small>CW</small>
            </div>
            {range(
              "مقیاس سرعت",
              "Velocity scale",
              "velocityScale",
              1,
              6,
              "m/s",
              0.1,
            )}
            {range("خط پایه", "Baseline", "baseline", -0.45, 0.45, "", 0.05)}
            {range("فیلتر دیواره", "Wall filter", "wallFilter", 0, 30, "cm/s")}
            {range(
              "جهت پرتو",
              "Gate lateral",
              "gateLateral",
              -0.8,
              0.8,
              "",
              0.02,
            )}
            <p className="control-hint">
              CW سرعت‌ها را در طول پرتو دریافت می‌کند و انتخاب عمق نمونه ندارد.
            </p>
          </div>
        )}
        {mode === "M" && (
          <div className="control-section">
            <div className="control-section-label">
              <ScanLine size={13} />
              <span>خط حرکت</span>
              <small>M-MODE</small>
            </div>
            {range(
              "جهت خط نمونه",
              "Gate lateral",
              "gateLateral",
              -0.8,
              0.8,
              "",
              0.02,
            )}
          </div>
        )}
        {(spectral || mode === "M") && (
          <div className="control-section">
            <div className="control-section-label">
              <Waves size={13} />
              <span>نمایش زمانی</span>
              <small>SWEEP</small>
            </div>
            {range(
              "سرعت پیمایش",
              "Sweep speed",
              "sweepSpeed",
              25,
              100,
              "mm/s",
              5,
            )}
          </div>
        )}
        {(mode === "Color" || spectral) && (
          <label className="invert-toggle">
            <span>
              <b>وارونگی جهت</b>
              <small>Invert Doppler</small>
            </span>
            <input
              aria-label="Invert Doppler"
              type="checkbox"
              checked={s.invert}
              disabled={disabled}
              onChange={(event) => update("invert", event.target.checked)}
            />
            <span className="toggle-track" aria-hidden="true" />
          </label>
        )}
      </div>
      <div className="controls-footer">
        <span className="tiny-led" />
        تنظیمات شبیه‌سازی آموزشی
      </div>
    </section>
  );
}

export default ControlsPanel;
