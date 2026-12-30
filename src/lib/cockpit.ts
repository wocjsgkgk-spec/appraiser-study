/**
 * 배치 22 — 학습 콕핏·오늘의 미션·집중 타이머·약점 레이더 순수 함수.
 * 1차·2차 동일 비중을 유지하고, 표본이 부족하면 약점을 단정하지 않는다.
 * 채점 근거 원칙과 무관한 표시·집계 전용 로직이다.
 */
import { essaySubjectRates } from "./analysis.ts";
import { dueCards } from "./cards.ts";
import { localDateKey, studyStreak } from "./exam.ts";
import { weeklyBalance } from "./planner.ts";
import { coreAttempts, dueWrongQuestions, subjectStats } from "./quiz.ts";
import { nextMilestone, type Milestone } from "./schedule.ts";
import type { AppState, StudyLog } from "./types.ts";

export type CockpitTab = "today" | "quiz" | "essay" | "calc" | "cards" | "law" | "stats" | "backup";

/* ---------- 균형 게이지 ---------- */

export interface BalanceGauge {
  firstRate: number;
  secondRate: number;
  first: number;
  second: number;
  firstGoal: number;
  secondGoal: number;
  /** 게이지에서 1차가 차지하는 비율(0-100). 기록이 없으면 50(중립) */
  firstShare: number;
  label: string;
}

/** 최근 7일 목표 달성률로 1차·2차 균형을 본다. 어느 쪽도 우대하지 않는다. */
export function balanceGauge(state: AppState, today: string): BalanceGauge {
  const b = weeklyBalance(state, today);
  const sum = b.firstRate + b.secondRate;
  const firstShare = sum === 0 ? 50 : Math.round((b.firstRate / sum) * 100);
  const label =
    sum === 0
      ? "최근 7일 기록이 없어 균형을 판단할 수 없습니다"
      : Math.abs(b.firstRate - b.secondRate) <= 20
        ? "1차와 2차가 균형을 이루고 있습니다"
        : b.firstRate < b.secondRate
          ? "1차 풀이가 뒤처져 있습니다"
          : "2차 답안이 뒤처져 있습니다";
  return { ...b, firstShare, label };
}

/* ---------- 콕핏 요약 ---------- */

export interface CockpitSummary {
  next: Milestone | null;
  streak: number;
  balance: BalanceGauge;
  wrongCount: number;
  dueCardCount: number;
  riskSubjects: string[];
  todayStudyMinutes: number;
  dailyGoalMinutes: number;
}

export function cockpitSummary(state: AppState, today: string): CockpitSummary {
  return {
    next: nextMilestone(state.examDates, today),
    streak: studyStreak(state, today),
    balance: balanceGauge(state, today),
    // 배치 71: 오늘 기한이 된 오답만 센다(간격 복습).
    wrongCount: dueWrongQuestions(state.questions, state.wrongNotes, today).length,
    dueCardCount: dueCards(state.cards, today).length,
    riskSubjects: subjectStats(state.attempts, state.questions)
      .filter((s) => s.failRisk)
      .map((s) => s.subject),
    todayStudyMinutes: (state.studyLogs ?? [])
      .filter((l) => l.date === today)
      .reduce((sum, l) => sum + Math.max(0, l.minutes), 0),
    dailyGoalMinutes: Math.max(0, state.studyGoals?.dailyMinutes ?? 60),
  };
}

/* ---------- 오늘의 미션 ---------- */

export interface DailyMission {
  id: string;
  side: "1차" | "2차" | "공통";
  title: string;
  detail: string;
  tab: CockpitTab;
  minutes: number;
  /** 수동 체크 또는 오늘 기록으로 자동 충족 */
  done: boolean;
  /** 오늘 기록이 있어 자동으로 완료로 본 경우 */
  autoDone: boolean;
}

function countToday(items: { at?: string; createdAt?: string }[], today: string): number {
  return items.filter((i) => localDateKey(i.at ?? i.createdAt ?? "") === today).length;
}

/**
 * 기록 기반 오늘의 미션(최대 5개). 오답·카드가 없으면 그 미션을 만들지 않고,
 * 1차와 2차 미션을 항상 함께 둬 같은 비중을 유지한다.
 * 완료 상태는 missionCompletions(수동 체크)와 오늘 활동 기록(자동)을 합친다.
 */
export function buildDailyMissions(state: AppState, today: string): DailyMission[] {
  const checked = new Set(state.missionCompletions?.[today] ?? []);
  const wrongCount = dueWrongQuestions(state.questions, state.wrongNotes, today).length;
  const dueCount = dueCards(state.cards, today).length;
  const attemptsToday = countToday(coreAttempts(state.attempts, state.questions), today);
  const answersToday = countToday(state.answers, today);
  const calcToday = countToday(state.calcAttempts ?? [], today);
  const clozeToday = countToday(state.clozeAttempts ?? [], today);
  const weakest = subjectStats(state.attempts, state.questions)
    .filter((s) => s.total >= 5 && s.accuracy !== null)
    .sort((a, b) => (a.accuracy ?? 100) - (b.accuracy ?? 100))[0];

  const raw: Omit<DailyMission, "done" | "autoDone">[] = [];
  if (wrongCount > 0) {
    raw.push({
      id: "mission-wrong",
      side: "1차",
      title: `오답 ${Math.min(wrongCount, 10)}문항 복습`,
      detail: `오늘 복습 기한이 된 오답 ${wrongCount}문항부터 다시 풀기`,
      tab: "quiz",
      minutes: Math.min(40, Math.max(10, Math.min(wrongCount, 10) * 2)),
    });
  }
  raw.push({
    id: "mission-essay",
    side: "2차",
    title: "2차 답안 1문항",
    detail:
      state.essays.length > 0
        ? "자필 답안을 올려 첨삭·채점까지 마치기"
        : "논술 문항을 등록하고 답안 1건 작성하기",
    tab: "essay",
    minutes: 50,
  });
  if (dueCount > 0) {
    raw.push({
      id: "mission-cards",
      side: "공통",
      title: `암기 카드 ${Math.min(dueCount, 30)}장 복습`,
      detail: `오늘 기한 카드 ${dueCount}장 중 오늘 분량 복습`,
      tab: "cards",
      minutes: Math.min(30, Math.max(5, Math.min(dueCount, 30))),
    });
  }
  raw.push({
    id: "mission-quiz",
    side: "1차",
    title: weakest ? `${weakest.subject} 10문항` : "1차 10문항 풀기",
    detail: weakest
      ? `정답률 ${weakest.accuracy}% (${weakest.total}문항)인 가장 약한 과목부터`
      : "과목당 5문항 이상 풀면 약한 과목을 정확히 짚을 수 있습니다",
    tab: "quiz",
    minutes: 20,
  });
  raw.push({
    id: "mission-calc",
    side: "공통",
    title: "계산 연습 1문제",
    detail: "거래사례비교·공시지가·수익환원·원가법 중 1문제를 단계별로",
    tab: "calc",
    minutes: 15,
  });
  if (clozeToday === 0 && state.statutes.length > 0 && raw.length < 5) {
    raw.push({
      id: "mission-law",
      side: "공통",
      title: "법령 빈칸 1건",
      detail: "확인 필요 조문부터 빈칸 학습으로 점검",
      tab: "law",
      minutes: 10,
    });
  }

  const auto: Record<string, boolean> = {
    // 오답 복습은 오늘 풀이가 있어야 자동 완료로 본다(단순 접속만으로 완료 처리 금지)
    "mission-wrong": attemptsToday > 0 && wrongCount === 0,
    "mission-essay": answersToday > 0,
    "mission-cards": false, // 카드 복습 여부는 기한 소진으로 단정하지 않는다
    "mission-quiz": attemptsToday >= 10,
    "mission-calc": calcToday > 0,
    "mission-law": clozeToday > 0,
  };
  return raw.slice(0, 5).map((m) => ({
    ...m,
    autoDone: auto[m.id] === true,
    done: checked.has(m.id) || auto[m.id] === true,
  }));
}

export function missionProgress(missions: DailyMission[]): { done: number; total: number; percent: number } {
  const done = missions.filter((m) => m.done).length;
  return {
    done,
    total: missions.length,
    percent: missions.length === 0 ? 0 : Math.round((done / missions.length) * 100),
  };
}

/** 미션 수동 체크를 토글한 새 missionCompletions를 만든다(원본 불변). */
export function toggleMissionCompletion(
  completions: Record<string, string[]> | undefined,
  today: string,
  missionId: string,
  checked: boolean,
): Record<string, string[]> {
  const next = { ...(completions ?? {}) };
  const set = new Set(next[today] ?? []);
  if (checked) set.add(missionId);
  else set.delete(missionId);
  next[today] = [...set];
  return next;
}

/* ---------- 집중 타이머(포모도로) ---------- */

export const POMODORO_DURATIONS = [25, 50] as const;
export type PomodoroDuration = (typeof POMODORO_DURATIONS)[number];

export interface PomodoroState {
  durationMinutes: PomodoroDuration;
  subject: string;
  running: boolean;
  /** 실행 중이면 종료 예정 시각(ms epoch). 탭 이동·새로고침에도 유지된다 */
  endsAt: number | null;
  /** 일시정지 상태의 남은 초 */
  remainingSeconds: number;
}

export function createPomodoro(durationMinutes: PomodoroDuration = 25, subject = "기타"): PomodoroState {
  const duration = POMODORO_DURATIONS.includes(durationMinutes) ? durationMinutes : 25;
  return {
    durationMinutes: duration,
    subject: subject.trim() || "기타",
    running: false,
    endsAt: null,
    remainingSeconds: duration * 60,
  };
}

/** 저장된 값을 방어적으로 정규화한다. 깨진 값은 기본 타이머로 되돌린다. */
export function normalizePomodoro(v: unknown): PomodoroState {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return createPomodoro();
  const r = v as Record<string, unknown>;
  const duration = r.durationMinutes === 50 ? 50 : 25;
  const base = createPomodoro(duration, typeof r.subject === "string" ? r.subject.slice(0, 50) : "기타");
  const remaining =
    typeof r.remainingSeconds === "number" && Number.isFinite(r.remainingSeconds)
      ? Math.min(duration * 60, Math.max(0, Math.round(r.remainingSeconds)))
      : duration * 60;
  const endsAt =
    typeof r.endsAt === "number" && Number.isFinite(r.endsAt) && r.endsAt > 0 ? r.endsAt : null;
  const running = r.running === true && endsAt !== null;
  return { ...base, running, endsAt: running ? endsAt : null, remainingSeconds: remaining };
}

export function pomodoroRemainingSeconds(state: PomodoroState, nowMs: number): number {
  if (state.running && state.endsAt !== null) {
    return Math.max(0, Math.ceil((state.endsAt - nowMs) / 1000));
  }
  return Math.min(state.durationMinutes * 60, Math.max(0, state.remainingSeconds));
}

export function pomodoroProgress(state: PomodoroState, nowMs: number): number {
  const total = state.durationMinutes * 60;
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, 1 - pomodoroRemainingSeconds(state, nowMs) / total));
}

export function startPomodoro(state: PomodoroState, nowMs: number): PomodoroState {
  const remaining = pomodoroRemainingSeconds(state, nowMs);
  const nextRemaining = remaining > 0 ? remaining : state.durationMinutes * 60;
  return { ...state, running: true, remainingSeconds: nextRemaining, endsAt: nowMs + nextRemaining * 1000 };
}

export function pausePomodoro(state: PomodoroState, nowMs: number): PomodoroState {
  return {
    ...state,
    running: false,
    endsAt: null,
    remainingSeconds: pomodoroRemainingSeconds(state, nowMs),
  };
}

export function resetPomodoro(state: PomodoroState): PomodoroState {
  return createPomodoro(state.durationMinutes, state.subject);
}

export function isPomodoroComplete(state: PomodoroState, nowMs: number): boolean {
  return state.running && pomodoroRemainingSeconds(state, nowMs) === 0;
}

export function formatPomodoroClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** 완료한 집중 세션을 공부 시간 기록으로 바꾼다. */
export function pomodoroStudyLog(state: PomodoroState, today: string, id: string): StudyLog {
  return {
    id,
    date: today,
    subject: state.subject.trim() || "기타",
    minutes: state.durationMinutes,
    memo: `집중 타이머 ${state.durationMinutes}분 완료`,
  };
}

/* ---------- 약점 레이더 ---------- */

export interface RadarAxis {
  label: string;
  side: "1차" | "2차";
  /** 0-100, 기록 없으면 null */
  value: number | null;
  /** 표본 수(1차 문항 수 / 2차 채점 횟수) */
  sample: number;
  /** 표본이 충분해 약점으로 단정할 수 있는지 */
  sufficient: boolean;
}

export interface WeaknessRadar {
  axes: RadarAxis[];
  /** 표본 충분한 축 중 가장 낮은 축. 없으면 null(단정 금지) */
  weakest: RadarAxis | null;
  insufficientLabels: string[];
  note: string;
}

export const RADAR_MIN_FIRST_SAMPLE = 5;
export const RADAR_MIN_SECOND_SAMPLE = 2;

/** 1차 5과목 정답률 + 2차 3과목 득점률(조정 점수 반영)을 한 레이더 축으로 만든다. */
export function weaknessRadar(state: AppState): WeaknessRadar {
  const first: RadarAxis[] = subjectStats(state.attempts, state.questions).map((s) => ({
    label: s.subject,
    side: "1차",
    value: s.accuracy,
    sample: s.total,
    sufficient: s.total >= RADAR_MIN_FIRST_SAMPLE && s.accuracy !== null,
  }));
  const second: RadarAxis[] = essaySubjectRates(state.essays, state.answers).map((s) => ({
    label: s.subject,
    side: "2차",
    value: s.rate,
    sample: s.count,
    sufficient: s.count >= RADAR_MIN_SECOND_SAMPLE && s.rate !== null,
  }));
  const axes = [...first, ...second];
  const weakest =
    axes
      .filter((a) => a.sufficient && a.value !== null)
      .sort((a, b) => (a.value ?? 100) - (b.value ?? 100))[0] ?? null;
  const insufficientLabels = axes.filter((a) => !a.sufficient).map((a) => a.label);
  const note =
    weakest === null
      ? `표본이 부족해 약점을 단정할 수 없습니다. 1차는 과목당 ${RADAR_MIN_FIRST_SAMPLE}문항, 2차는 과목당 ${RADAR_MIN_SECOND_SAMPLE}회 채점부터 비교하세요.`
      : insufficientLabels.length > 0
        ? `가장 낮은 축은 ${weakest.label} ${weakest.value}%입니다. 다만 ${insufficientLabels.join(", ")}은(는) 표본이 부족해 아직 비교 대상이 아닙니다.`
        : `가장 낮은 축은 ${weakest.label} ${weakest.value}%입니다. 기록 기반 참고 지표이며 합격 예측이 아닙니다.`;
  return { axes, weakest, insufficientLabels, note };
}

/** 레이더 축 값들을 SVG 좌표로 바꾼다. null은 중심(0)에 둔다. */
export function radarPoints(
  values: (number | null)[],
  cx: number,
  cy: number,
  radius: number,
): { x: number; y: number }[] {
  if (values.length === 0) return [];
  return values.map((v, i) => {
    const angle = (Math.PI * 2 * i) / values.length - Math.PI / 2;
    const r = radius * (Math.min(100, Math.max(0, v ?? 0)) / 100);
    return {
      x: Math.round((cx + r * Math.cos(angle)) * 10) / 10,
      y: Math.round((cy + r * Math.sin(angle)) * 10) / 10,
    };
  });
}

export function radarPolygonPoints(values: (number | null)[], cx: number, cy: number, radius: number): string {
  return radarPoints(values, cx, cy, radius)
    .map((p) => `${p.x},${p.y}`)
    .join(" ");
}

/** 이보다 오래 지난 만료 세션은 공부 기록으로 남기지 않는다(앱을 오래 닫아 둔 경우). */
export const POMODORO_STALE_MS = 2 * 60 * 60 * 1000;

export type PomodoroCompletion =
  | { action: "none" }
  | { action: "log"; logDateKey: string }
  | { action: "expire" };

/**
 * 완료 판정(배치 27): 기록 날짜는 감지일이 아니라 종료 예정일 기준이다
 * (자정을 넘긴 세션). 종료 후 오래 지나서야 열었으면 기록 없이 만료 처리한다.
 */
export function pomodoroCompletion(state: PomodoroState, nowMs: number): PomodoroCompletion {
  if (!isPomodoroComplete(state, nowMs) || state.endsAt === null) return { action: "none" };
  if (nowMs - state.endsAt > POMODORO_STALE_MS) return { action: "expire" };
  const d = new Date(state.endsAt);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { action: "log", logDateKey: key };
}
