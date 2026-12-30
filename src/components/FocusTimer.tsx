"use client";

import { useEffect, useRef, useState } from "react";
import { celebrate } from "@/lib/celebrate";
import {
  createPomodoro,
  formatPomodoroClock,
  isPomodoroComplete,
  pomodoroCompletion,
  normalizePomodoro,
  pausePomodoro,
  pomodoroProgress,
  pomodoroRemainingSeconds,
  pomodoroStudyLog,
  resetPomodoro,
  startPomodoro,
  POMODORO_DURATIONS,
  type PomodoroDuration,
  type PomodoroState,
} from "@/lib/cockpit";
import type { Updater } from "./shared";
import { focusPillMode } from "@/lib/batch41";

const STORAGE_KEY = "appraiser-pomodoro-v1";
const SUBJECTS = [
  "민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학",
  "감정평가실무", "감정평가이론", "감정평가 및 보상법규", "영어", "기타",
];

/**
 * 집중 타이머(포모도로). page 최상위에 떠 있어 탭을 이동해도 유지되고,
 * 종료 예정 시각을 localStorage에 남겨 새로고침해도 이어진다.
 * 완료하면 공부 시간 기록(studyLogs)에 자동으로 반영한다.
 */
export default function FocusTimer({ update }: { update: Updater }) {
  const [timer, setTimer] = useState<PomodoroState>(() => {
    try {
      const raw = typeof window === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
      return raw ? normalizePomodoro(JSON.parse(raw)) : createPomodoro();
    } catch {
      return createPomodoro();
    }
  });
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState("");
  const timerRef = useRef(timer);
  const loggedEndsAt = useRef<number | null>(null);

  useEffect(() => {
    timerRef.current = timer;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
    } catch { /* 저장 실패 시에도 타이머는 동작한다 */ }
  }, [timer]);

  useEffect(() => {
    if (!timer.running) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    // 숨은 탭에서는 interval이 늦어진다. 돌아오는 즉시 현재 시각으로 판정한다.
    const onVisible = () => { if (!document.hidden) setNow(Date.now()); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [timer.running]);

  // 완료 감지: 같은 세션을 두 번 기록하지 않는다.
  // 기록 날짜는 종료 예정일 기준, 오래 지난 세션은 기록 없이 만료 안내만 한다(배치 27).
  /* eslint-disable react-hooks/set-state-in-effect -- 타이머 만료 반응 */
  useEffect(() => {
    // 타이머 만료는 외부 시간 경과에 대한 반응이라 이펙트에서 상태를 정리한다.
    if (!isPomodoroComplete(timer, now)) return;
    if (timer.endsAt !== null && loggedEndsAt.current === timer.endsAt) return;
    loggedEndsAt.current = timer.endsAt;
    const completion = pomodoroCompletion(timer, now);
    if (completion.action === "log") {
      // 배치 74: 로그 id를 종료 예정 시각으로 결정적으로 만들어,
      // 여러 탭이 같은 세션 완료를 기록해도 중복이 쌓이지 않게 한다.
      const log = pomodoroStudyLog(timer, completion.logDateKey, `pomodoro-${timer.endsAt}`);
      update((s) =>
        (s.studyLogs ?? []).some((l) => l.id === log.id)
          ? s
          : { ...s, studyLogs: [...(s.studyLogs ?? []), log] },
      );
      setNotice(`집중 ${timer.durationMinutes}분 완료 — 공부 시간 기록에 반영했습니다. 잠깐 쉬세요.`);
      void celebrate();
    } else {
      setNotice("이전 집중 타이머가 이미 끝나 있어 기록하지 않았습니다. 새로 시작하세요.");
    }
    setTimer((t) => ({ ...resetPomodoro(t), remainingSeconds: t.durationMinutes * 60 }));
    setOpen(true);
  }, [timer, now, update]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const remaining = pomodoroRemainingSeconds(timer, now);
  const progress = Math.round(pomodoroProgress(timer, now) * 100);
  const started = timer.running || remaining < timer.durationMinutes * 60;

  return (
    <div className={`focus-timer${open ? " open" : ""} mode-${focusPillMode(started, open)}`}>
      <button
        type="button"
        className="focus-timer-pill"
        aria-expanded={open}
        aria-label={timer.running ? `집중 타이머 실행 중, 남은 시간 ${formatPomodoroClock(remaining)}` : started ? `집중 타이머 일시정지, 남은 시간 ${formatPomodoroClock(remaining)}` : "집중 타이머 열기"}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2.5M9 2h6" />
        </svg>
        {/* 유휴 상태에서는 작게 줄여 본문을 가리지 않는다(배치 30). */}
        {started && <strong>{formatPomodoroClock(remaining)}</strong>}
        <span className="focus-timer-pill-label">{timer.running ? "집중 중" : started ? "일시정지" : "집중 타이머"}</span>
      </button>
      {open && (
        <div className="focus-timer-panel" role="group" aria-label="집중 타이머"
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <strong>집중 타이머</strong>
            <button type="button" className="ghost focus-timer-close" aria-label="집중 타이머 닫기" onClick={() => setOpen(false)}>닫기</button>
          </div>
          <div className="focus-timer-clock" role="timer" aria-label={`남은 시간 ${formatPomodoroClock(remaining)}`}>
            {formatPomodoroClock(remaining)}
          </div>
          <div className="progress" role="progressbar" aria-label="집중 타이머 진행률" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <div className="row" role="group" aria-label="집중 시간 선택">
            {POMODORO_DURATIONS.map((d: PomodoroDuration) => (
              <button
                key={d}
                type="button"
                className="ghost"
                aria-pressed={timer.durationMinutes === d}
                disabled={timer.running}
                onClick={() => { setNotice(""); setTimer(createPomodoro(d, timerRef.current.subject)); setNow(Date.now()); }}
              >
                {d}분
              </button>
            ))}
            <label className="focus-timer-subject">
              과목{" "}
              <select
                value={timer.subject}
                disabled={timer.running}
                onChange={(e) => setTimer((t) => ({ ...t, subject: e.target.value }))}
              >
                {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          </div>
          <div className="row">
            {!timer.running ? (
              <button type="button" className="primary" onClick={() => { setNotice(""); const n = Date.now(); setNow(n); setTimer((t) => startPomodoro(t, n)); }}>
                {started && remaining > 0 ? "이어서 시작" : "시작"}
              </button>
            ) : (
              <button type="button" className="ghost" onClick={() => { const n = Date.now(); setNow(n); setTimer((t) => pausePomodoro(t, n)); }}>
                일시정지
              </button>
            )}
            <button type="button" className="ghost" onClick={() => { setNotice(""); loggedEndsAt.current = null; setTimer((t) => resetPomodoro(t)); setNow(Date.now()); }}>
              리셋
            </button>
          </div>
          <p className="muted">완료하면 {timer.subject} 공부 시간으로 자동 기록됩니다. 탭을 이동해도 타이머는 유지됩니다.</p>
          {notice && <p className="banner good" role="status">{notice}</p>}
        </div>
      )}
    </div>
  );
}
