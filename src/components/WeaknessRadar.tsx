"use client";

import { radarPoints, radarPolygonPoints, weaknessRadar } from "@/lib/cockpit";
import type { AppState } from "@/lib/types";

const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 104;
const LABEL_RADIUS = 118;

/** 약점 레이더: 1차 정답률·2차 득점률을 SVG 레이더와 막대로 함께 보여준다(배치 22). */
export default function WeaknessRadar({ state }: { state: AppState }) {
  const radar = weaknessRadar(state);
  const values = radar.axes.map((a) => a.value);
  const labelPoints = radarPoints(
    radar.axes.map(() => 100),
    CENTER,
    CENTER,
    LABEL_RADIUS,
  );
  const ariaLabel = radar.axes
    .map((a) => `${a.label} ${a.value === null ? "기록 없음" : `${a.value}%`}`)
    .join(", ");

  return (
    <div className="card">
      <h3>약점 레이더 (1차 정답률 · 2차 득점률)</h3>
      <div className="radar-layout">
        <svg
          className="radar-svg"
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={`과목별 약점 레이더. ${ariaLabel}. ${radar.note}`}
        >
          {[25, 50, 75, 100].map((ring) => (
            <polygon
              key={ring}
              className="radar-grid"
              points={radarPolygonPoints(radar.axes.map(() => ring), CENTER, CENTER, RADIUS)}
            />
          ))}
          {radarPoints(radar.axes.map(() => 100), CENTER, CENTER, RADIUS).map((p, i) => (
            <line key={i} className="radar-axis" x1={CENTER} y1={CENTER} x2={p.x} y2={p.y} />
          ))}
          <polygon className="radar-area" points={radarPolygonPoints(values, CENTER, CENTER, RADIUS)} />
          {radarPoints(values, CENTER, CENTER, RADIUS).map((p, i) => (
            <circle
              key={radar.axes[i].label}
              className={radar.axes[i].sufficient ? "radar-dot" : "radar-dot insufficient"}
              cx={p.x}
              cy={p.y}
              r={4}
            />
          ))}
          {labelPoints.map((p, i) => (
            <text
              key={radar.axes[i].label}
              className="radar-label"
              x={p.x}
              y={p.y}
              textAnchor={p.x < CENTER - 12 ? "end" : p.x > CENTER + 12 ? "start" : "middle"}
              dominantBaseline="middle"
            >
              {radar.axes[i].label.replace("감정평가 및 ", "").replace("감정평가", "")}
            </text>
          ))}
        </svg>
        <div className="radar-bars">
          {radar.axes.map((a) => (
            <div key={`${a.side}-${a.label}`} className="radar-bar-row">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span>
                  <span className="badge accent">{a.side}</span> {a.label}
                </span>
                <span className="muted">
                  {a.value === null
                    ? "기록 없음"
                    : `${a.value}% · ${a.side === "1차" ? `${a.sample}문항` : `${a.sample}회 채점`}`}
                  {!a.sufficient && a.value !== null ? " · 표본 부족" : ""}
                </span>
              </div>
              <div
                className="progress"
                role="progressbar"
                aria-label={`${a.label} ${a.side === "1차" ? "정답률" : "득점률"}`}
                aria-valuenow={a.value ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="progress-fill"
                  style={{
                    width: `${a.value ?? 0}%`,
                    background: !a.sufficient
                      ? "var(--line-strong)"
                      : (a.value ?? 100) < 40
                        ? "var(--danger)"
                        : a.side === "1차"
                          ? "var(--good)"
                          : "var(--gold)",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="muted">{radar.note}</p>
      <p className="muted">
        회색 점·막대는 표본이 부족한 과목입니다(1차 과목당 5문항, 2차 과목당 2회 채점 미만).
        2차 득점률은 조정 점수를 반영합니다.
      </p>
    </div>
  );
}
