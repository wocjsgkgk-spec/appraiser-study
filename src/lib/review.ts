import type { AppState } from "./types.ts";
import { localDateKey } from "./exam.ts";
import { weeklyBalance } from "./planner.ts";
import { subjectStats } from "./quiz.ts";
import { weakRubrics } from "./analysis.ts";
import { syncAgeDays } from "./ops.ts";
import { scheduleIssues } from "./schedule.ts";

export interface DataIssue { level: "warn" | "info"; title: string; detail: string; tab: string; }

/** 키·데이터 없이 지금 조치할 수 있는 데이터 품질 점검. */
export function dataQuality(state: AppState, today: string): DataIssue[] {
  const issues: DataIssue[] = [];
  const sampleQ = state.questions.filter((q) => q.source === "sample").length;
  const userQ = state.questions.length - sampleQ;
  if (userQ === 0) issues.push({ level: "warn", title: "실제 기출이 아직 없습니다", detail: `샘플 문제 ${sampleQ}개만 있어 정답률이 실력을 반영하지 않습니다. 기출을 등록하거나 CSV로 가져오세요.`, tab: "quiz" });
  const noExpl = state.questions.filter((q) => q.source === "user" && !q.explanation.trim()).length;
  if (noExpl > 0) issues.push({ level: "info", title: `해설 없는 문제 ${noExpl}개`, detail: "오답 복습 때 해설이 없으면 같은 실수를 반복하기 쉽습니다.", tab: "quiz" });
  const sampleE = state.essays.filter((e) => e.source === "sample").length;
  if (state.essays.length - sampleE === 0) issues.push({ level: "warn", title: "실제 2차 문항이 아직 없습니다", detail: "샘플 문항만 있어 채점 표본이 부족합니다. 기출 문항과 채점기준표를 등록하세요.", tab: "essay" });
  const noModel = state.essays.filter((e) => e.source === "user" && !e.modelAnswer?.trim()).length;
  if (noModel > 0) issues.push({ level: "info", title: `모범답안 없는 문항 ${noModel}개`, detail: "모범답안·학원 채점안이 있으면 채점 보정과 비교가 정확해집니다.", tab: "essay" });
  const stale = state.statutes.filter((s) => s.needsCheck || (s.checkedAt && daysBetween(s.checkedAt, today) > 180)).length;
  if (stale > 0) issues.push({ level: "warn", title: `원문 확인이 필요한 조문 ${stale}개`, detail: "샘플 요약이거나 확인한 지 180일이 넘은 조문입니다. 채점 근거로 쓰기 전에 원문과 대조하세요.", tab: "law" });
  if (!state.lastBackupAt) issues.push({ level: "warn", title: "백업 기록이 없습니다", detail: "데이터는 이 브라우저에만 있습니다. 백업 ZIP을 한 번 내려받아 두세요.", tab: "backup" });
  else if (daysBetween(localDateKey(state.lastBackupAt), today) > 14) issues.push({ level: "info", title: "마지막 백업이 14일을 넘었습니다", detail: "최근 학습 기록을 잃지 않게 백업을 다시 내려받으세요.", tab: "backup" });
  if (!state.examDates?.first && !state.examDates?.second) issues.push({ level: "info", title: "시험일이 설정되지 않았습니다", detail: "오늘 학습 탭에서 접수·1차·2차 일정을 넣으면 D-day와 캘린더 내보내기가 동작합니다.", tab: "today" });
  for (const issue of scheduleIssues(state.examDates)) {
    issues.push({ level: "warn", title: "시험 일정 날짜 순서 확인", detail: issue, tab: "today" });
  }
  if ((state.examDates?.first || state.examDates?.second) && !state.examDates?.applyStart) {
    issues.push({ level: "info", title: "접수 일정이 비어 있습니다", detail: "원서 접수 시작·종료일을 넣으면 접수 D-day와 큐 알림이 동작합니다.", tab: "today" });
  }
  const syncAge = syncAgeDays(state, today);
  if (syncAge !== null && syncAge > 7) issues.push({ level: "info", title: `마지막 동기화가 ${syncAge}일 전입니다`, detail: "다른 기기와 데이터가 벌어졌을 수 있습니다. 백업 탭에서 업로드하거나 다운로드해 맞추세요.", tab: "backup" });
  const overdue = state.cards.filter((c) => c.dueDate < today).length;
  if (overdue >= 20) issues.push({ level: "info", title: `기한 지난 암기 카드 ${overdue}장`, detail: "한 번에 다 하지 말고 오늘 큐 분량부터 나눠 복습하세요.", tab: "cards" });
  return issues;
}

function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86_400_000);
}

export interface WeeklyReview { markdown: string; focus: string[]; }

/** 최근 7일 회고와 다음 주 집중 항목을 데이터에서 만든다. 합격 예측이 아니다. */
export function weeklyReview(state: AppState, today: string): WeeklyReview {
  const bal = weeklyBalance(state, today);
  const stats = subjectStats(state.attempts, state.questions).filter((s) => s.total >= 5 && s.accuracy !== null);
  const weakest = [...stats].sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0))[0];
  const weak = weakRubrics(state.answers, 3);
  const focus: string[] = [];
  if (bal.firstRate + 20 < bal.secondRate) focus.push("1차 오답 복습 비중을 늘리기");
  else if (bal.secondRate + 20 < bal.firstRate) focus.push("2차 논술 답안 1문항씩 꾸준히 쓰기");
  else focus.push("1차·2차 균형 유지하기");
  if (weakest) focus.push(`${weakest.subject} 집중 (정답률 ${weakest.accuracy}%)`);
  if (weak[0]) focus.push(`2차 약점 항목 "${weak[0].name}" 보완 (득점률 ${weak[0].rate}%)`);
  const issues = dataQuality(state, today);
  if (issues[0]) focus.push(issues[0].title);
  const lines = [
    `# 주간 회고 (${today} 기준 최근 7일)`,
    "",
    `- 1차 풀이 ${bal.first}/${bal.firstGoal} (${bal.firstRate}%), 2차 답안 ${bal.second}/${bal.secondGoal} (${bal.secondRate}%)`,
    `- 균형 판단: ${bal.recommendation}`,
    weakest ? `- 가장 약한 1차 과목: ${weakest.subject} 정답률 ${weakest.accuracy}% (${weakest.total}문제)` : "- 1차 과목별 표본이 아직 부족합니다(과목당 5문제 이상 필요).",
    weak.length ? `- 2차 약점 항목: ${weak.map((w) => `${w.name} ${w.rate}%`).join(", ")}` : "- 2차 채점 표본이 아직 부족합니다.",
    "",
    "## 다음 주 집중",
    ...focus.map((f) => `- ${f}`),
    "",
    "> 기록 기반 회고이며 합격 예측이 아닙니다.",
  ];
  return { markdown: lines.join("\n"), focus };
}
