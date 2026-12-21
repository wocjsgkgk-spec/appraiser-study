"use client";

import { useEffect, useState } from "react";
import { EXAM_PRESET_2027, mergePresetMilestones } from "@/lib/ops";
import { ddayLabel } from "@/lib/queue";
import {
  buildMilestones, dueReminders, remainingPlan, scheduleIssues, studyPhase,
} from "@/lib/schedule";
import type { AppState } from "@/lib/types";

const REMIND_OPTIONS = [1, 3, 7, 14, 30];
const NOTIFY_KEY = "appraiser-study-notified";

/**
 * 시험 일정 카드: 접수·1차·2차·사용자 마일스톤 D-day, 학습 구간,
 * 남은 주 수 역산, 알림 기준일과 브라우저 알림(앱을 열 때만 동작).
 * 푸시 알림은 서버·VAPID 키가 필요해 넣지 않았다 (docs/BACKLOG.md).
 */
export default function ScheduleCard({
  state, today, update,
}: {
  state: AppState;
  today: string;
  update: (fn: (s: AppState) => AppState) => void;
}) {
  const exam = state.examDates ?? {};
  const milestones = buildMilestones(exam, today);
  const phase = studyPhase(exam, today);
  const plan = remainingPlan(state, today);
  const issues = scheduleIssues(exam);
  const remindDays = exam.remindDays ?? 7;
  const [newLabel, setNewLabel] = useState("");
  const [newDate, setNewDate] = useState("");
  const [notifyMsg, setNotifyMsg] = useState("");
  const milestonesKey = JSON.stringify(exam.milestones ?? []);

  const setExam = (patch: Partial<AppState["examDates"]>) =>
    update((s) => ({ ...s, examDates: { ...s.examDates, ...patch } }));

  // 알림 권한이 이미 허용돼 있으면, 기준일 안 일정 중 오늘 처음 보는 것만 알린다.
  useEffect(() => {
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const due = dueReminders(exam, today, remindDays);
    if (due.length === 0) return;
    let seen: string[] = [];
    try { seen = JSON.parse(localStorage.getItem(NOTIFY_KEY) ?? "[]") as string[]; } catch { seen = []; }
    const fresh = due.filter((m) => !seen.includes(`${today}:${m.id}`));
    for (const m of fresh) {
      try {
        new Notification(`감정평가사 일정: ${m.label}`, {
          body: m.status === "ongoing"
            ? `${m.date}~${m.endDate} 진행 중입니다.`
            : m.daysLeft === 0 ? "오늘입니다." : `${m.daysLeft}일 남았습니다 (${m.date}).`,
        });
      } catch { /* 알림 실패는 화면 표시로 충분하다 */ }
    }
    if (fresh.length > 0) {
      try {
        localStorage.setItem(NOTIFY_KEY, JSON.stringify(
          [...seen.filter((k) => k.startsWith(today)), ...fresh.map((m) => `${today}:${m.id}`)],
        ));
      } catch { /* 저장 실패 시 다음 방문에 다시 알릴 수 있다 */ }
    }
    // exam 객체는 매 렌더 새로 만들어지므로 날짜 값들로만 의존한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today, remindDays, exam.applyStart, exam.applyEnd, exam.first, exam.second, milestonesKey]);

  async function enableNotify() {
    if (typeof Notification === "undefined") {
      setNotifyMsg("이 브라우저는 알림을 지원하지 않습니다. .ics 캘린더 알림을 쓰세요.");
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifyMsg(perm === "granted"
      ? `알림을 켰습니다. 앱을 열 때 ${remindDays}일 안 일정을 알려줍니다. 앱을 닫은 상태의 푸시는 지원하지 않습니다.`
      : "알림이 허용되지 않았습니다. 브라우저 사이트 설정에서 허용하거나 .ics 캘린더 알림을 쓰세요.");
  }

  function addMilestone() {
    const label = newLabel.trim();
    if (!label || !newDate) return;
    const id = `m-${Date.now().toString(36)}`;
    setExam({ milestones: [...(exam.milestones ?? []), { id, label: label.slice(0, 60), date: newDate }] });
    setNewLabel("");
    setNewDate("");
  }

  const dateField = (
    label: string, value: string | undefined,
    onChange: (v: string | undefined) => void,
  ) => (
    <label style={{ margin: 0 }}>
      {label}{" "}
      <input type="date" style={{ width: "auto" }} value={value ?? ""} aria-label={label}
        onChange={(e) => onChange(e.target.value || undefined)} />
    </label>
  );

  return (
    <div className="card card-accent">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <strong>시험 일정 D-day</strong>
        <span className="muted">응시 연도 공고(Q-Net)로 날짜를 확인해 넣으세요.</span>
      </div>
      {phase && (
        <p className="schedule-phase">
          <strong>{phase.label}</strong> <span className="muted">{phase.detail}</span>
        </p>
      )}
      {milestones.length > 0 && (
        <ul className="milestone-list">
          {milestones.map((m) => (
            <li key={m.id} className={`milestone ${m.status}${m.done ? " done" : ""}`}>
              <span className="milestone-label">
                {m.kind === "custom" ? (
                  <label className="milestone-check">
                    <input type="checkbox" checked={!!m.done} aria-label={`${m.label} 완료`}
                      onChange={(e) => setExam({
                        milestones: (exam.milestones ?? []).map((x) =>
                          x.id === m.id ? { ...x, done: e.target.checked } : x),
                      })} />
                    {m.label}
                  </label>
                ) : m.label}
              </span>
              <span className="muted">{m.date}{m.endDate ? `~${m.endDate}` : ""}</span>
              <strong>{m.status === "ongoing" ? "진행 중" : ddayLabel(m.daysLeft)}</strong>
              {m.kind === "custom" && (
                <button type="button" className="ghost" aria-label={`${m.label} 일정 삭제`}
                  onClick={() => setExam({
                    milestones: (exam.milestones ?? []).filter((x) => x.id !== m.id),
                  })}>
                  삭제
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {plan && (
        <p className="muted">
          {plan.targetLabel}까지 약 {plan.weeksLeft}주 · 지금 주간 목표를 유지하면
          1차 약 {plan.firstTotal}문항, 2차 약 {plan.secondTotal}편을 쌓을 수 있습니다.
        </p>
      )}
      {issues.map((issue) => (
        <div key={issue} className="banner danger" role="alert">{issue}</div>
      ))}
      <div className="row">
        {dateField("접수 시작", exam.applyStart, (v) => setExam({ applyStart: v }))}
        {dateField("접수 종료", exam.applyEnd, (v) => setExam({ applyEnd: v }))}
        {dateField("1차 시험일", exam.first, (v) => setExam({ first: v }))}
        {dateField("2차 시험일", exam.second, (v) => setExam({ second: v }))}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" className="ghost"
          onClick={() => setExam({
            first: EXAM_PRESET_2027.first, second: EXAM_PRESET_2027.second,
            applyStart: EXAM_PRESET_2027.applyStart, applyEnd: EXAM_PRESET_2027.applyEnd,
            milestones: mergePresetMilestones(exam.milestones, EXAM_PRESET_2027.milestones),
          })}>
          2027 사전공고 일정 적용 (1차 접수 {EXAM_PRESET_2027.applyStart}~{EXAM_PRESET_2027.applyEnd.slice(5)} · 2차 접수·발표 포함)
        </button>
        <span className="muted">{EXAM_PRESET_2027.note}</span>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <input value={newLabel} maxLength={60} placeholder="내 일정 이름 (예: 1차 합격자 발표)"
          aria-label="내 일정 이름" style={{ width: "auto", flex: "1 1 220px" }}
          onChange={(e) => setNewLabel(e.target.value)} />
        <input type="date" value={newDate} aria-label="내 일정 날짜" style={{ width: "auto" }}
          onChange={(e) => setNewDate(e.target.value)} />
        <button type="button" className="ghost" disabled={!newLabel.trim() || !newDate}
          onClick={addMilestone}>
          일정 추가
        </button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <label style={{ margin: 0 }}>
          알림 기준{" "}
          <select value={remindDays} aria-label="알림 기준일" style={{ width: "auto" }}
            onChange={(e) => setExam({ remindDays: Number(e.target.value) })}>
            {REMIND_OPTIONS.map((d) => <option key={d} value={d}>{d}일 전부터</option>)}
          </select>
        </label>
        <button type="button" className="ghost" onClick={() => void enableNotify()}>
          브라우저 알림 켜기
        </button>
        <span className="muted">
          기준일 안 일정은 오늘 큐 맨 위에도 올라옵니다. 앱을 닫은 상태의 알림은
          백업 탭 .ics 캘린더 내보내기를 쓰세요.
        </span>
      </div>
      {notifyMsg && <p className="muted" role="status">{notifyMsg}</p>}
    </div>
  );
}
