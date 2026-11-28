import { useMemo } from "react";
import type { SimState } from "../sim/types";
import { pressureAtPhase } from "../sim/physics";
import { ecgVoltage } from "../sim/ecg";
const colors = {
  lv: "#e4b76b",
  la: "#b891dd",
  rv: "#6ca4db",
  aorta: "#5cd7bf",
};
export function PhysiologyPanel({
  state,
  phase,
}: {
  state: SimState;
  phase: number;
}) {
  const curves = useMemo(
    () =>
      Object.keys(colors).map((key) => ({
        key,
        path: Array.from({ length: 181 }, (_, i) => {
          const p = pressureAtPhase(i / 180, state.scenario);
          return `${i ? "L" : "M"}${((i / 180) * 520 + 35).toFixed(1)},${(155 - (p[key as keyof typeof p] / 160) * 125).toFixed(1)}`;
        }).join(" "),
      })),
    [state.scenario],
  );
  const values = pressureAtPhase(phase, state.scenario);
  return (
    <section className="physiology-panel panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">HEMODYNAMICS</span>
          <h2>همودینامیک آموزشی</h2>
        </div>
        <span className="tag amber">فشار مدل‌شده</span>
      </div>
      <div className="pressure-chart" dir="ltr">
        <svg
          viewBox="0 0 580 190"
          aria-label="نمودار فشار مدل‌شده؛ اندازه‌گیری از فیلم نیست"
          role="img"
        >
          {[0, 40, 80, 120, 160].map((v) => (
            <g key={v}>
              <line
                x1="35"
                x2="555"
                y1={155 - (v / 160) * 125}
                y2={155 - (v / 160) * 125}
                stroke="#27313b"
                strokeDasharray="3 5"
              />
              <text
                x="27"
                y={159 - (v / 160) * 125}
                textAnchor="end"
                fill="#7f91a2"
                fontSize="10"
              >
                {v}
              </text>
            </g>
          ))}
          {curves.map((c) => (
            <path
              key={c.key}
              d={c.path}
              fill="none"
              stroke={colors[c.key as keyof typeof colors]}
              strokeWidth="1.7"
            />
          ))}
          <line
            x1={35 + phase * 520}
            x2={35 + phase * 520}
            y1="20"
            y2="157"
            stroke="#ecf3f7"
            opacity=".6"
          />
          <text x="35" y="179" fill="#7f91a2" fontSize="10">
            0
          </text>
          <text x="520" y="179" fill="#7f91a2" fontSize="10">
            1 cycle
          </text>
          <text x="4" y="14" fill="#7f91a2" fontSize="10">
            mmHg
          </text>
        </svg>
      </div>
      <div className="pressure-legend" dir="ltr">
        {Object.entries(colors).map(([key, color]) => (
          <span key={key}>
            <i style={{ background: color }} />
            {key.toUpperCase()}{" "}
            <b>{values[key as keyof typeof values].toFixed(0)}</b>
          </span>
        ))}
      </div>
      <p className="quiet-note">
        منحنی‌ها از مدل آموزشی ساخته می‌شوند؛ فشار اندازه‌گیری‌شدهٔ بیمار نیستند.
      </p>
    </section>
  );
}
export function EcgStrip({
  phase,
  heartRate,
}: {
  phase: number;
  heartRate: number;
}) {
  const points = Array.from(
    { length: 241 },
    (_, i) => `${(i / 240) * 245},${26 - ecgVoltage(i / 240) * 18}`,
  ).join(" ");
  return (
    <div className="ecg-strip" dir="ltr">
      <span className="ecg-label">
        ECG <small>MODEL</small>
      </span>
      <svg viewBox="0 0 735 52" role="img" aria-label="ECG مدل آموزشی">
        {[0, 1, 2].map((i) => (
          <polyline
            key={i}
            points={points}
            transform={`translate(${i * 245},0)`}
            fill="none"
            stroke="#67d6b3"
            strokeWidth="1.5"
          />
        ))}
        <line
          x1={phase * 245 + 245}
          x2={phase * 245 + 245}
          y1="4"
          y2="48"
          stroke="#d9fff0"
          opacity=".7"
        />
      </svg>
      <span className="ecg-heart">
        {heartRate}
        <small>bpm</small>
      </span>
    </div>
  );
}
