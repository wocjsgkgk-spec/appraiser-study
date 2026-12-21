"use client";

import { useState } from "react";
import { planMarkdown, togglePlanCheck, weeklyPace, weeklyPlan } from "@/lib/batch24";
import type { AppState } from "@/lib/types";

type Tab = "today" | "quiz" | "essay" | "calc" | "cards" | "law" | "tutor" | "stats" | "backup";

/** 배치 24: 7일 학습 계획표 + 복습 예보 + 주간 페이스 (오늘 패널 그리드 안, 첫 화면 카드 추가 없음) */
export default function WeeklyPlanner({
  state, today, update, go,
}: {
  state: AppState;
  today: string;
  update: (fn: (s: AppState) => AppState) => void;
  go: (tab: Tab) => void;
}) {
  const plan = weeklyPlan(state, today);
  const pace = weeklyPace(state, today);
  const checks = state.planChecks ?? {};
  const [copied, setCopied] = useState(false);
  const maxDue = Math.max(1, ...plan.map((d) => d.dueCards));

  async function copyPlan() {
    try {
      await navigator.clipboard.writeText(planMarkdown(plan, pace));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  }

  return (
    <div className="card weekly-planner">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h3 style={{ margin: 0 }}>7일 학습 계획표</h3>
        <button type="button" className="ghost" onClick={() => void copyPlan()}>
          {copied ? "복사됨" : "계획표 복사"}
        </button>
      </div>
      <p className="muted">
        매일 1차·2차를 같은 비중으로 배치하고 약한 과목부터 돌립니다. 합격 예측이 아닌 계획 보조입니다.
      </p>
      <div className="pace-grid" aria-label="주간 페이스">
        <div className="pace-item">
          <span>1차 {pace.firstDone}/{pace.firstGoal}문항</span>
          <div className="pace-bar"><span style={{ width: `${pace.firstRate}%` }} /></div>
          <strong>{pace.firstRate}%</strong>
        </div>
        <div className="pace-item">
          <span>2차 {pace.secondDone}/{pace.secondGoal}답안</span>
          <div className="pace-bar second"><span style={{ width: `${pace.secondRate}%` }} /></div>
          <strong>{pace.secondRate}%</strong>
        </div>
        <div className="pace-item">
          <span>공부 {pace.studyMinutes}/{pace.studyGoal}분</span>
          <div className="pace-bar study"><span style={{ width: `${pace.studyRate}%` }} /></div>
          <strong>{pace.studyRate}%</strong>
        </div>
      </div>
      <p className="muted" role="status">{pace.verdict}</p>
      <div className="plan-list">
        {plan.map((day) => {
          const done = new Set(checks[day.date] ?? []);
          return (
            <div key={day.date} className={`plan-day${day.isToday ? " today" : ""}`}>
              <div className="plan-date">
                <strong>{day.date.slice(5)} ({day.weekday}){day.isToday ? " 오늘" : ""}</strong>
                <span className="muted">목표 {day.targetMinutes}분</span>
              </div>
              <label className="plan-task">
                <input type="checkbox" checked={done.has("first")}
                  aria-label={`${day.date} 1차 계획 완료`}
                  onChange={(e) => update((s) => ({ ...s, planChecks: togglePlanCheck(s.planChecks, day.date, "first", e.target.checked) }))} />
                <span className={done.has("first") ? "done-title" : ""}>1차 · {day.firstTask}</span>
              </label>
              <label className="plan-task">
                <input type="checkbox" checked={done.has("second")}
                  aria-label={`${day.date} 2차 계획 완료`}
                  onChange={(e) => update((s) => ({ ...s, planChecks: togglePlanCheck(s.planChecks, day.date, "second", e.target.checked) }))} />
                <span className={done.has("second") ? "done-title" : ""}>2차 · {day.secondTask}</span>
              </label>
              <div className="plan-due" aria-label={`${day.date} 복습 카드 ${day.dueCards}장`}>
                <span className="muted">카드 {day.dueCards}장</span>
                <div className="due-bar"><span style={{ width: `${Math.round((day.dueCards / maxDue) * 100)}%` }} /></div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="row">
        <button type="button" className="ghost" onClick={() => go("quiz")}>1차로 가기</button>
        <button type="button" className="ghost" onClick={() => go("essay")}>2차로 가기</button>
        <button type="button" className="ghost" onClick={() => go("cards")}>카드 복습</button>
      </div>
    </div>
  );
}
