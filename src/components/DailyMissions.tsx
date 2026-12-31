"use client";

import { buildDailyMissions, missionProgress, toggleMissionCompletion } from "@/lib/cockpit";
import type { AppState } from "@/lib/types";
import type { Updater } from "./shared";

/** 오늘의 미션: 기록 기반으로 자동 생성되는 체크리스트(배치 22). */
export default function DailyMissions({
  state,
  today,
  update,
  go,
}: {
  state: AppState;
  today: string;
  update: Updater;
  go: (tab: string) => void;
}) {
  const missions = buildDailyMissions(state, today);
  const progress = missionProgress(missions);
  return (
    <div className="card mission-card">
      <div className="section-head mission-head">
        <h3>오늘의 미션</h3>
        <span className="muted" role="status">
          {progress.done}/{progress.total} 완료 · {progress.percent}%
        </span>
      </div>
      <div
        className="progress mission-progress"
        role="progressbar"
        aria-label="오늘의 미션 진행률"
        aria-valuenow={progress.percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="progress-fill" style={{ width: `${progress.percent}%` }} />
      </div>
      {missions.length === 0 ? (
        <div className="empty-state">
          <strong>오늘 미션을 만들 기록이 아직 없습니다.</strong>
          <p className="muted">1차 문제나 2차 답안을 하나 시작하면 기록에 맞춰 미션이 생깁니다.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button type="button" className="primary" onClick={() => go("quiz")}>1차 퀴즈로 가기</button>
            <button type="button" className="ghost" onClick={() => go("essay")}>2차 첨삭으로 가기</button>
          </div>
        </div>
      ) : (
        <ul className="mission-list">
          {missions.map((m) => (
            <li key={m.id} className={`mission-item${m.done ? " done" : ""}`}>
              {/* 배치 80: 체크박스 시각 크기는 유지하고 히트 영역만 40px로 넓힌다. */}
              <label className="mission-check">
              <input
                type="checkbox"
                aria-label={`${m.title} 완료`}
                checked={m.done}
                disabled={m.autoDone}
                title={m.autoDone ? "오늘 기록으로 자동 완료됐습니다" : undefined}
                onChange={(e) =>
                  update((s) => ({
                    ...s,
                    missionCompletions: toggleMissionCompletion(
                      s.missionCompletions,
                      today,
                      m.id,
                      e.target.checked,
                    ),
                  }))
                }
              />
              </label>
              <div className="mission-body">
                <strong className={m.done ? "done-title" : ""}>{m.title}</strong>{" "}
                <span className="badge accent">{m.side}</span>{" "}
                <span className="badge">약 {m.minutes}분</span>
                {m.autoDone && <span className="badge good">기록으로 완료</span>}
                <div className="muted">{m.detail}</div>
              </div>
              <button type="button" className="ghost" aria-label={`${m.title} 하러 가기`} onClick={() => go(m.tab)}>
                하러 가기
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted mission-note">
        미션은 오답·복습 카드·오늘 기록에 맞춰 매일 새로 만들어집니다. 직접 체크하거나,
        해당 활동을 마치면 자동으로 완료 표시됩니다.
      </p>
    </div>
  );
}
