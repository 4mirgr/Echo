import { useRef } from "react";
import { Move, RotateCw, Navigation, CircleDot } from "lucide-react";
import type { Probe, SimState, View } from "../sim/types";
import { windows, type WindowName } from "../sim/recorded-windows";
import { viewQuality } from "../sim/anatomy";
import { SettingSlider } from "./ControlsPanel";
import "./panels.css";

export interface ProbePanelProps {
  state: SimState;
  onChange: (probe: Probe) => void;
  onViewChange: (view: View) => void;
  disabled?: boolean;
  recorded?: {
    window: WindowName;
    quality: number;
    onPreset: (window: WindowName) => void;
    onPlace: (x: number, y: number) => void;
  };
}
const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));
const anchors: Record<View, [number, number]> = {
  A4C: [179, 163],
  PLAX: [158, 123],
  PSAX: [158, 123],
};
const viewNames: Record<View, string> = {
  PLAX: "محور بلند",
  PSAX: "محور کوتاه",
  A4C: "چهارحفره‌ای",
};

export function ProbePanel({
  state,
  onChange,
  onViewChange,
  disabled = false,
  recorded,
}: ProbePanelProps) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef(false);
  const p = state.probe;
  const anchor = recorded
    ? windows[recorded.window].anchor
    : anchors[state.view];
  const point = [anchor[0] + p.x * 10, anchor[1] + p.y * 10];
  const quality = Math.round(
    clamp(recorded?.quality ?? viewQuality(state), 0, 1) * 100,
  );
  const update = <K extends keyof Probe>(key: K, value: number) =>
    onChange({ ...p, [key]: value });
  const moveTo = (clientX: number, clientY: number) => {
    if (disabled || !svg.current) return;
    const bounds = svg.current.getBoundingClientRect();
    const scale = Math.min(bounds.width / 300, bounds.height / 224);
    const offsetX = (bounds.width - 300 * scale) / 2;
    const offsetY = (bounds.height - 224 * scale) / 2;
    const x = (clientX - bounds.left - offsetX) / scale;
    const y = (clientY - bounds.top - offsetY) / scale;
    if (recorded) {
      recorded.onPlace(x, y);
      return;
    }
    onChange({
      ...p,
      x: Number(clamp((x - anchor[0]) / 10, -3, 3).toFixed(1)),
      y: Number(clamp((y - anchor[1]) / 10, -3, 3).toFixed(1)),
    });
  };
  const range = (
    label: string,
    ariaLabel: string,
    key: keyof Probe,
    min: number,
    max: number,
    unit: string,
    step = 1,
  ) => (
    <SettingSlider
      label={label}
      ariaLabel={ariaLabel}
      value={p[key]}
      min={min}
      max={max}
      unit={unit}
      step={step}
      disabled={disabled}
      onChange={(value) => update(key, value)}
    />
  );
  return (
    <section className="probe-panel" aria-label="کنترل پروب">
      <div className="panel-heading">
        <span className="panel-heading-title">
          <Navigation size={17} />
          موقعیت پروب
        </span>
        <span className="panel-caption" dir="ltr">
          PROBE
        </span>
      </div>
      <div
        className={recorded ? "view-presets recorded-presets" : "view-presets"}
        role="group"
        aria-label="نمای استاندارد"
      >
        {recorded
          ? (Object.keys(windows) as WindowName[]).map((window) => (
              <button
                key={window}
                type="button"
                className={recorded.window === window ? "is-active" : ""}
                aria-pressed={recorded.window === window}
                disabled={disabled}
                onClick={() => recorded.onPreset(window)}
              >
                {windows[window].label}
              </button>
            ))
          : (["PLAX", "PSAX", "A4C"] as View[]).map((view) => (
              <button
                key={view}
                type="button"
                aria-pressed={state.view === view}
                className={state.view === view ? "is-active" : ""}
                disabled={disabled}
                onClick={() => onViewChange(view)}
              >
                <strong>{view}</strong>
                <span>{viewNames[view]}</span>
              </button>
            ))}
      </div>
      <div className={`probe-visual${disabled ? " is-disabled" : ""}`}>
        <svg
          ref={svg}
          className="chest-map"
          viewBox="0 0 300 224"
          role="application"
          aria-label="Probe placement"
          tabIndex={disabled ? -1 : 0}
          onPointerDown={(event) => {
            if (disabled) return;
            drag.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            moveTo(event.clientX, event.clientY);
          }}
          onPointerMove={(event) => {
            if (drag.current) moveTo(event.clientX, event.clientY);
          }}
          onPointerUp={(event) => {
            drag.current = false;
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            drag.current = false;
          }}
          onKeyDown={(event) => {
            if (disabled) return;
            const key = event.key;
            if (
              !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)
            )
              return;
            event.preventDefault();
            if (key === "ArrowLeft" || key === "ArrowRight")
              update(
                "x",
                clamp(p.x + (key === "ArrowLeft" ? -0.2 : 0.2), -3, 3),
              );
            else
              update("y", clamp(p.y + (key === "ArrowUp" ? -0.2 : 0.2), -3, 3));
          }}
        >
          <defs>
            <radialGradient id="torso-shade">
              <stop offset="0" stopColor="#324456" />
              <stop offset="1" stopColor="#182430" />
            </radialGradient>
            <linearGradient id="scan-fan" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#58dcc1" stopOpacity=".33" />
              <stop offset="1" stopColor="#58dcc1" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="probe-metal" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#e5f4f2" />
              <stop offset=".5" stopColor="#869d9c" />
              <stop offset="1" stopColor="#d0e1df" />
            </linearGradient>
          </defs>
          <g
            className="chest-grid"
            stroke="#26333f"
            strokeWidth=".5"
            opacity=".65"
          >
            {[35, 65, 95, 125, 155, 185, 215, 245, 275].map((x) => (
              <line key={`x${x}`} x1={x} x2={x} y1="8" y2="216" />
            ))}
            {[20, 50, 80, 110, 140, 170, 200].map((y) => (
              <line key={`y${y}`} x1="15" x2="285" y1={y} y2={y} />
            ))}
          </g>
          <path
            d="M125 11 Q127 31 111 36 L87 42 Q66 48 58 72 L38 137 L57 146 L76 109 L72 210 Q150 224 228 210 L224 109 L243 146 L262 137 L242 72 Q234 48 213 42 L189 36 Q173 31 175 11"
            fill="url(#torso-shade)"
            stroke="#4c6173"
            strokeWidth="1.2"
          />
          <path
            d="M125 11 Q150 21 175 11 M111 36 Q128 52 150 45 Q172 52 189 36 M150 47 L150 150"
            fill="none"
            stroke="#6e8090"
            strokeWidth="1.1"
            opacity=".6"
          />
          <path
            d="M140 55 Q111 51 100 77 Q88 109 96 153 Q115 170 141 153Z M160 55 Q189 51 200 77 Q212 109 204 153 Q185 170 159 153Z"
            fill="#111e2a"
            stroke="#42586a"
            opacity=".7"
          />
          {[66, 79, 92, 105, 118, 131].map((y, i) => (
            <g
              key={y}
              stroke="#698091"
              fill="none"
              strokeWidth="1"
              opacity={0.48 - i * 0.035}
            >
              <path d={`M146 ${y} Q121 ${y + 10} 99 ${y - 2}`} />
              <path d={`M154 ${y} Q179 ${y + 10} 201 ${y - 2}`} />
            </g>
          ))}
          <path
            d="M149 98 C170 86 183 106 178 122 C177 139 165 156 158 165 C147 148 130 131 132 116 C132 104 140 96 149 98Z"
            fill="#854d55"
            opacity=".48"
            stroke="#bd747d"
            strokeWidth=".7"
          />
          <path
            d="M148 100 Q153 127 158 159 M136 116 Q153 122 177 116"
            fill="none"
            stroke="#ce8d94"
            opacity=".55"
            strokeWidth=".8"
          />
          <g fill="#8293a4" fontSize="9" fontFamily="monospace">
            <text x="66" y="29">
              R
            </text>
            <text x="228" y="29">
              L
            </text>
            <text x="18" y="210" fontSize="7">
              ANTERIOR / TEACHING MAP
            </text>
          </g>
          {recorded &&
            Object.entries(windows)
              .filter(([key]) => key !== recorded.window)
              .map(([key, item]) => (
                <circle
                  key={key}
                  cx={item.anchor[0]}
                  cy={item.anchor[1]}
                  r="5"
                  fill="#6ba299"
                  stroke="#abd2c8"
                  strokeWidth="1"
                >
                  <title>{item.label}</title>
                </circle>
              ))}
          <circle
            cx={anchor[0]}
            cy={anchor[1]}
            r="18"
            fill="none"
            stroke="#59dcc3"
            strokeOpacity=".28"
            strokeDasharray="3 4"
          />
          <circle
            cx={anchor[0]}
            cy={anchor[1]}
            r="3"
            fill="#59dcc3"
            opacity=".5"
          />
          <g
            transform={`translate(${point[0]},${point[1]}) rotate(${p.rotation})`}
          >
            <path
              d={`M0 0 L${-24 + p.tilt * 0.3} ${-57} Q0 -68 ${24 + p.tilt * 0.3} -57Z`}
              fill="url(#scan-fan)"
              stroke="#59dcc3"
              strokeOpacity=".3"
              strokeWidth=".6"
            />
            <ellipse cx="0" cy="3" rx="16" ry="8" fill="#09151a" opacity=".6" />
            <path
              d="M-8 1 L-7 -17 Q0 -23 7 -17 L8 1 Q0 8 -8 1Z"
              fill="url(#probe-metal)"
              stroke="#e9faf5"
              strokeWidth=".7"
            />
            <rect x="-5" y="-3" width="10" height="6" rx="2" fill="#59dcc3" />
            <circle cx="-5" cy="-14" r="2" fill="#fbca79" />
            <path
              d="M0 -20 Q-14 -31 -8 -42"
              fill="none"
              stroke="#8eacae"
              strokeWidth="2.5"
            />
          </g>
          <g transform="translate(228 172)" opacity=".8">
            <ellipse
              cx="18"
              cy="13"
              rx="23"
              ry="7"
              fill="none"
              stroke="#405564"
            />
            <path
              d={`M18 4 L${8 + p.rock * 0.3} -20 L${26 + p.rock * 0.3} -20Z`}
              fill="#59dcc3"
              fillOpacity=".18"
              stroke="#59dcc3"
              strokeWidth=".7"
            />
            <path
              d="M18 7 V-24"
              stroke="#7d929d"
              strokeWidth=".7"
              strokeDasharray="2 2"
            />
            <text x="18" y="33" fill="#8e9eaa" fontSize="7" textAnchor="middle">
              SCAN PLANE
            </text>
          </g>
        </svg>
        <span className="probe-map-hint">
          <Move size={10} />
          پروب را بکشید یا از کلیدهای جهت استفاده کنید
        </span>
      </div>
      <div className="probe-quality">
        <div>
          <CircleDot size={12} />
          <span>
            {recorded ? "هم‌راستایی با نزدیک‌ترین فیلم" : "کیفیت پنجرهٔ مدل"}
          </span>
          <b dir="ltr">{quality}%</b>
        </div>
        <div className="quality-track">
          <span
            style={{
              width: `${quality}%`,
              background:
                quality > 65
                  ? "var(--accent, #59dcc3)"
                  : quality > 30
                    ? "#e7b56b"
                    : "#dd7b7b",
            }}
          />
        </div>
      </div>
      <div className="probe-slider-grid">
        {range("جابجایی افقی", "Probe X", "x", -3, 3, "cm", 0.1)}
        {range("جابجایی عمودی", "Probe Y", "y", -3, 3, "cm", 0.1)}
        {range(
          "چرخش",
          "Rotation",
          "rotation",
          recorded ? -30 : -90,
          recorded ? 150 : 90,
          "°",
        )}
        {range("شیب پروب", "Tilt", "tilt", -35, 35, "°")}
        {range("گهواره‌ای", "Rock", "rock", -35, 35, "°")}
        {range("تماس با پوست", "Contact", "contact", 0, 100, "%")}
      </div>
      <button
        type="button"
        aria-label="Reset probe"
        className="probe-reset"
        disabled={disabled}
        onClick={() =>
          onChange({ x: 0, y: 0, rotation: 0, tilt: 0, rock: 0, contact: 85 })
        }
      >
        <RotateCw size={13} />
        بازگشت به وضعیت استاندارد
      </button>
    </section>
  );
}

export default ProbePanel;
