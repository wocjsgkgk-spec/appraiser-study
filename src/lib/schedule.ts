/**
 * 시험 일정(접수·1차·2차·사용자 마일스톤)과 D-day 계산.
 * 날짜 연산은 네이티브 Date로 충분해 date-fns 등 새 의존성을 넣지 않았다
 * (검사 근거: docs/NOTICE.md 배치 17).
 */
import type { AppState, ExamDates } from "./types.ts";

export const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 존재하는 날짜(yyyy-mm-dd)인지 검증한다. 2027-02-30 같은 값은 false. */
export function isValidDateKey(key: string | undefined): key is string {
  if (!key || !DATE_KEY_RE.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** 목표일까지 남은 일수. 오늘=0, 지났으면 음수, 잘못된 날짜면 null. */
export function daysUntilDate(dateKey: string | undefined, today: string): number | null {
  if (!isValidDateKey(dateKey) || !isValidDateKey(today)) return null;
  const target = Date.parse(`${dateKey}T00:00:00Z`);
  const base = Date.parse(`${today}T00:00:00Z`);
  return Math.round((target - base) / 86_400_000);
}

export type MilestoneKind = "apply" | "first" | "second" | "custom";

export interface Milestone {
  id: string;
  label: string;
  date: string;
  /** 접수처럼 기간인 일정이면 종료일 */
  endDate?: string;
  kind: MilestoneKind;
  done?: boolean;
  daysLeft: number;
  status: "past" | "today" | "upcoming" | "ongoing";
}

/** 접수·시험일·사용자 마일스톤을 날짜순으로 합친다. 잘못된 날짜는 버린다. */
export function buildMilestones(examDates: ExamDates | undefined, today: string): Milestone[] {
  const raw: Omit<Milestone, "daysLeft" | "status">[] = [];
  if (examDates?.applyStart) {
    raw.push({
      id: "apply", label: "원서 접수", date: examDates.applyStart,
      endDate: examDates.applyEnd, kind: "apply",
    });
  }
  if (examDates?.first) raw.push({ id: "first", label: "1차 시험", date: examDates.first, kind: "first" });
  if (examDates?.second) raw.push({ id: "second", label: "2차 시험", date: examDates.second, kind: "second" });
  for (const m of examDates?.milestones ?? []) {
    raw.push({ id: m.id, label: m.label, date: m.date, kind: "custom", done: m.done });
  }
  return raw
    .filter((m) => isValidDateKey(m.date))
    .map((m) => {
      const daysLeft = daysUntilDate(m.date, today) ?? 0;
      const endLeft = m.endDate ? daysUntilDate(m.endDate, today) : null;
      const status: Milestone["status"] =
        endLeft !== null && daysLeft < 0 && endLeft >= 0 ? "ongoing"
        : daysLeft < 0 ? "past"
        : daysLeft === 0 ? "today"
        : "upcoming";
      return { ...m, daysLeft, status };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** 오늘 이후 가장 가까운 미완료 일정(진행 중 접수 포함). 없으면 null. */
export function nextMilestone(examDates: ExamDates | undefined, today: string): Milestone | null {
  return buildMilestones(examDates, today).find(
    (m) => !m.done && (m.status === "ongoing" || m.status === "today" || m.status === "upcoming"),
  ) ?? null;
}

/** 알림 기준일(일 전) 안에 들어온 미완료 일정. 앱을 열 때 알림 후보로 쓴다. */
export function dueReminders(
  examDates: ExamDates | undefined,
  today: string,
  remindDays: number,
): Milestone[] {
  const limit = Math.max(0, Math.floor(remindDays));
  return buildMilestones(examDates, today).filter(
    (m) => !m.done && m.status !== "past" && m.daysLeft <= limit,
  );
}

export interface StudyPhase { label: string; detail: string; weeksLeft: number | null; }

/**
 * 남은 기간 구간(참고용). 합격 예측이 아니라 학습 비중을 가늠하는 구간 표시다.
 * 1차가 지났으면 2차 기준으로 본다.
 */
export function studyPhase(examDates: ExamDates | undefined, today: string): StudyPhase | null {
  const first = daysUntilDate(examDates?.first, today);
  const second = daysUntilDate(examDates?.second, today);
  const target = first !== null && first >= 0
    ? { label: "1차", days: first }
    : second !== null && second >= 0
      ? { label: "2차", days: second }
      : null;
  if (!target) return null;
  const weeksLeft = Math.ceil(target.days / 7);
  const phase =
    target.days > 180 ? { label: "기초 다지기 구간", detail: "1차 개념과 2차 목차 틀을 같은 비중으로 쌓을 때입니다." }
    : target.days > 90 ? { label: "심화 구간", detail: "오답·약점 항목을 줄이며 1차와 2차를 병행할 때입니다." }
    : target.days > 30 ? { label: "실전 구간", detail: "모의고사 비중을 늘리고 시간 배분을 익힐 때입니다." }
    : target.days > 7 ? { label: "마무리 구간", detail: "새 범위보다 오답·자주 잊는 카드·핵심 조문 복습이 우선입니다." }
    : { label: "시험 직전", detail: "컨디션 관리와 핵심 요약 확인만 남기세요." };
  return { ...phase, detail: `${target.label}까지 약 ${weeksLeft}주. ${phase.detail}`, weeksLeft };
}

export interface RemainingPlan {
  weeksLeft: number;
  /** 주간 목표를 유지하면 시험까지 쌓이는 총량(1차 문항·2차 답안) */
  firstTotal: number;
  secondTotal: number;
  targetLabel: string;
}

/** 남은 주 수 × 주간 목표로 1차·2차 총량을 역산한다. 목표가 없으면 기본값(70/7). */
export function remainingPlan(state: AppState, today: string): RemainingPlan | null {
  const first = daysUntilDate(state.examDates?.first, today);
  const second = daysUntilDate(state.examDates?.second, today);
  const target = first !== null && first >= 0
    ? { label: "1차 시험", days: first }
    : second !== null && second >= 0
      ? { label: "2차 시험", days: second }
      : null;
  if (!target) return null;
  const weeksLeft = Math.max(0, Math.ceil(target.days / 7));
  const weeklyFirst = Math.max(1, state.studyGoals?.weeklyFirst ?? 70);
  const weeklySecond = Math.max(1, state.studyGoals?.weeklySecond ?? 7);
  return {
    weeksLeft,
    firstTotal: weeksLeft * weeklyFirst,
    secondTotal: weeksLeft * weeklySecond,
    targetLabel: target.label,
  };
}

/** 일정 날짜 순서가 어긋난 경우의 경고 문장 목록. */
export function scheduleIssues(examDates: ExamDates | undefined): string[] {
  const issues: string[] = [];
  if (!examDates) return issues;
  const { applyStart, applyEnd, first, second } = examDates;
  if (isValidDateKey(applyStart) && isValidDateKey(applyEnd) && applyEnd < applyStart) {
    issues.push("접수 종료일이 시작일보다 빠릅니다. 날짜를 다시 확인하세요.");
  }
  if (isValidDateKey(applyEnd) && isValidDateKey(first) && first <= applyEnd) {
    issues.push("1차 시험일이 접수 종료일보다 빠르거나 같습니다. 공고 날짜를 다시 확인하세요.");
  }
  if (isValidDateKey(first) && isValidDateKey(second) && second <= first) {
    issues.push("2차 시험일이 1차보다 빠르거나 같습니다. 공고 날짜를 다시 확인하세요.");
  }
  for (const [label, value] of [["접수 시작일", applyStart], ["접수 종료일", applyEnd], ["1차 시험일", first], ["2차 시험일", second]] as const) {
    if (value && !isValidDateKey(value)) issues.push(`${label}(${value})이 존재하지 않는 날짜입니다.`);
  }
  return issues;
}
