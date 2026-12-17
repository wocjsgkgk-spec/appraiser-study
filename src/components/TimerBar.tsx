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
  const statusClass = state.finished
    ? "finished"
    : state.warning
      ? "warning"
      : "ok";
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong className="timer-clock">
          경과 {formatClock(state.elapsedSeconds)}
        </strong>
        <strong
          className={`timer-clock${statusClass === "ok" ? "" : ` ${statusClass}`}`}
          role="timer"
          aria-label={
            state.finished
              ? `시간 종료, 초과 ${formatClock(state.overtimeSeconds)}`
              : `남은 시간 ${formatClock(state.remainingSeconds)}`
          }
        >
          {state.finished
            ? `시간 종료 (초과 ${formatClock(state.overtimeSeconds)})`
            : `남은 시간 ${formatClock(state.remainingSeconds)}`}
        </strong>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-label="제한 시간 진행률"
        aria-valuenow={Math.round(state.progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`progress-fill timer-${statusClass}`}
          style={{ width: `${state.progress * 100}%` }}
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
