"use client";

import { formatClock, type TimerState } from "@/lib/training";

/** 경과·남은 시간과 진행 막대를 보여주는 타이머 표시줄 */
export default function TimerBar({
  state,
  running,
  onStart,
  onPause,
  onReset,
}: {
  state: TimerState;
  running: boolean;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
}) {
  const barColor = state.finished
    ? "#b3261e"
    : state.warning
      ? "#d97706"
      : "#2e7d5b";
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong style={{ fontSize: 20 }}>
          경과 {formatClock(state.elapsedSeconds)}
        </strong>
        <strong
          style={{
            fontSize: 20,
            color: state.finished ? "#b3261e" : state.warning ? "#d97706" : undefined,
          }}
        >
          {state.finished
            ? `시간 종료 (초과 ${formatClock(state.overtimeSeconds)})`
            : `남은 시간 ${formatClock(state.remainingSeconds)}`}
        </strong>
      </div>
      <div
        style={{ height: 10, background: "var(--line)", borderRadius: 5, margin: "8px 0" }}
        role="progressbar"
        aria-label="제한 시간 진행률"
        aria-valuenow={Math.round(state.progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          style={{
            height: 10,
            borderRadius: 5,
            width: `${state.progress * 100}%`,
            background: barColor,
            transition: "width 0.3s linear",
          }}
        />
      </div>
      <div className="row">
        {!running ? (
          <button className="primary" onClick={onStart}>
            {state.elapsedSeconds > 0 ? "재개" : "타이머 시작"}
          </button>
        ) : (
          <button className="ghost" onClick={onPause}>
            일시정지
          </button>
        )}
        <button className="ghost" onClick={onReset}>
          초기화
        </button>
        {state.warning && !state.finished && (
          <span className="badge danger">마무리 시간입니다</span>
        )}
      </div>
    </div>
  );
}
