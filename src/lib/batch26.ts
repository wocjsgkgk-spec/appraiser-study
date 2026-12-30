// 배치 26: 학습 배지, 주간 리포트, 화면 밀도, 토스트 문구
import type { AppState } from "./types";
import { localDateKey } from "./exam.ts";
import { coreAttempts } from "./quiz.ts";

export type Density = "comfortable" | "compact";
export function normalizeDensity(v: string | null | undefined): Density {
  return v === "compact" ? "compact" : "comfortable";
}
export function nextDensity(d: Density): Density {
  return d === "comfortable" ? "compact" : "comfortable";
}
export function densityLabel(d: Density): string {
  return d === "compact" ? "촘촘히" : "넉넉히";
}

export interface Badge { id: string; label: string; detail: string; earned: boolean; progress: string }

function inLastDays(dateStr: string, today: string, days: number): boolean {
  const t = Date.parse(`${today}T00:00:00Z`);
  // ISO 시각 앞 10자는 UTC 날짜라 한국시간 새벽 활동이 전날로 밀린다(배치 37).
  // 현지 날짜로 바꿔 비교한다. 깨진 날짜는 localDateKey가 ""를 돌려 제외된다.
  const key = localDateKey(dateStr);
  const d = key ? Date.parse(`${key}T00:00:00Z`) : Number.NaN;
  if (Number.isNaN(t) || Number.isNaN(d)) return false;
  const diff = Math.round((t - d) / 86400000);
  return diff >= 0 && diff < days;
}

export function studyBadges(state: AppState, today: string): Badge[] {
  const attempts = coreAttempts(state.attempts ?? [], state.questions ?? []);
  const answers = state.answers ?? [];
  const logs = state.studyLogs ?? [];
  const weekAttempts = attempts.filter((a) => inLastDays(a.at ?? "", today, 7)).length;
  const weekAnswers = answers.filter((a) => inLastDays(a.createdAt ?? "", today, 7)).length;
  const weekMinutes = logs.filter((l) => inLastDays(l.date ?? "", today, 7)).reduce((s, l) => s + (l.minutes || 0), 0);
  const balanced = weekAttempts >= 20 && weekAnswers >= 2;
  return [
    { id: "first-week", label: "1차 시동", detail: "최근 7일 1차 20문항", earned: weekAttempts >= 20, progress: `${Math.min(weekAttempts, 20)}/20문항` },
    { id: "essay-week", label: "2차 시동", detail: "최근 7일 2차 답안 2개", earned: weekAnswers >= 2, progress: `${Math.min(weekAnswers, 2)}/2답안` },
    { id: "balance", label: "균형 학습", detail: "1차와 2차를 같은 주에 병행", earned: balanced, progress: balanced ? "달성" : "1차 20문항 + 2차 2답안" },
    { id: "focus-300", label: "집중 300분", detail: "최근 7일 공부 300분", earned: weekMinutes >= 300, progress: `${Math.min(weekMinutes, 300)}/300분` },
    { id: "cards-50", label: "카드 수집가", detail: "암기 카드 50장 보유", earned: (state.cards?.length ?? 0) >= 50, progress: `${Math.min(state.cards?.length ?? 0, 50)}/50장` },
    { id: "law-10", label: "조문 탐험", detail: "법령 조문 10개 등록", earned: (state.statutes?.length ?? 0) >= 10, progress: `${Math.min(state.statutes?.length ?? 0, 10)}/10개` },
  ];
}

export function weeklyReportMarkdown(state: AppState, today: string): string {
  const badges = studyBadges(state, today);
  const earned = badges.filter((b) => b.earned);
  const weekAttempts = coreAttempts(state.attempts ?? [], state.questions ?? []).filter((a) => inLastDays(a.at ?? "", today, 7));
  const correct = weekAttempts.filter((a) => a.correct).length;
  const rate = weekAttempts.length ? Math.round((correct / weekAttempts.length) * 100) : 0;
  const weekAnswers = (state.answers ?? []).filter((a) => inLastDays(a.createdAt ?? "", today, 7)).length;
  const weekMinutes = (state.studyLogs ?? []).filter((l) => inLastDays(l.date ?? "", today, 7)).reduce((s, l) => s + (l.minutes || 0), 0);
  const lines = [
    `# 감정평가사 주간 학습 리포트 (${today} 기준 최근 7일)`,
    "",
    `- 1차: ${weekAttempts.length}문항, 정답률 ${rate}%`,
    `- 2차: 답안 ${weekAnswers}개`,
    `- 공부 시간: ${weekMinutes}분`,
    `- 획득 배지: ${earned.length ? earned.map((b) => b.label).join(", ") : "아직 없음"}`,
    "",
    "## 다음 주 집중",
    weekAttempts.length < 20 ? "- 1차 표본 쌓기: 오답과 약한 과목부터" : "- 1차 약한 과목 유지·보완",
    weekAnswers < 2 ? "- 2차 답안 2개 작성과 첨삭 확인" : "- 2차 약점 항목 반복 훈련",
    "- 법령 조문은 원문 확인 후 등록, 로컬 LLM 결과는 초안으로만 사용",
  ];
  return lines.join("\n");
}

export function toastMessage(kind: "queue-done" | "theme" | "density" | "report" | "goal"): string {
  switch (kind) {
    case "queue-done": return "오늘 큐를 모두 마쳤습니다. 수고하셨습니다.";
    case "theme": return "테마를 바꿨습니다.";
    case "density": return "화면 밀도를 바꿨습니다.";
    case "report": return "주간 리포트를 복사했습니다.";
    case "goal": return "오늘 한 줄 목표를 저장했습니다.";
  }
}
