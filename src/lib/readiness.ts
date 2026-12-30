import { coreAttempts, subjectStats } from "./quiz.ts";
import { axisRates } from "./analysis.ts";
import type { AppState } from "./types.ts";
import { finalGradeTotal } from "./score.ts";

export interface Readiness {
  /** 0-100, 기록이 전혀 없으면 null */
  score: number | null;
  firstScore: number | null;
  secondScore: number | null;
  weakestSubject: string | null;
  weakestAxis: "law" | "ai" | null;
  recommendation: string;
  sampleNote: string;
}

/**
 * 1차와 2차를 같은 비중으로 본 준비도 지표.
 * 합격 예측이 아니라 학습 균형을 보기 위한 참고 지표다.
 * 표본이 적으면 점수를 낮게 보정해 과신을 막는다.
 */
export function readiness(state: AppState): Readiness {
  const stats = subjectStats(state.attempts, state.questions);
  const attempted = stats.filter((s) => s.accuracy !== null);
  const firstRaw =
    attempted.length === 0
      ? null
      : Math.round(
          attempted.reduce((sum, s) => sum + (s.accuracy ?? 0), 0) /
            attempted.length,
        );
  // 과목 커버리지 보정: 5과목 중 풀이한 과목 비율만큼 반영
  const firstScore =
    firstRaw === null
      ? null
      : Math.round(firstRaw * (0.5 + 0.5 * (attempted.length / stats.length)));

  const graded = state.answers.filter((a) => a.grade && a.grade.maxTotal > 0);
  const secondRaw =
    graded.length === 0
      ? null
      : Math.round(
          (graded.reduce((sum, a) => sum + (a.grade ? finalGradeTotal(a.grade) : 0), 0) /
            graded.reduce((sum, a) => sum + (a.grade?.maxTotal ?? 0), 0)) *
            100,
        );
  // 채점 표본 보정: 5회 이상이면 온전히 반영
  const secondScore =
    secondRaw === null
      ? null
      : Math.round(secondRaw * (0.5 + 0.5 * Math.min(1, graded.length / 5)));

  const score =
    firstScore === null && secondScore === null
      ? null
      : Math.round(((firstScore ?? 0) + (secondScore ?? 0)) / 2);

  const weakest = [...attempted].sort(
    (a, b) => (a.accuracy ?? 100) - (b.accuracy ?? 100),
  )[0];
  const ax = axisRates(state.answers);
  const weakestAxis =
    ax.law === null || ax.ai === null ? null : ax.law <= ax.ai ? "law" : "ai";

  const recommendation =
    score === null
      ? "1차 풀이와 2차 채점 기록이 쌓이면 준비도가 표시됩니다."
      : firstScore === null
        ? "1차 풀이 기록이 없습니다. 오늘 1차 문제부터 풀어보세요."
        : secondScore === null
          ? "2차 채점 기록이 없습니다. 오늘 논술 1문항을 써보세요."
          : firstScore + 15 < secondScore
            ? `1차가 뒤처져 있습니다.${weakest ? ` ${weakest.subject}부터 복습하세요.` : ""}`
            : secondScore + 15 < firstScore
              ? `2차가 뒤처져 있습니다.${weakestAxis === "law" ? " 법령 근거 항목을 먼저 보완하세요." : weakestAxis === "ai" ? " 쟁점·구성 항목을 먼저 보완하세요." : ""}`
              : "1차와 2차가 균형을 이루고 있습니다. 약한 과목 위주로 유지하세요.";

  const sampleNote = `1차 ${coreAttempts(state.attempts, state.questions).length}문항 · 2차 채점 ${graded.length}회 기준의 참고 지표입니다. 합격 예측이 아닙니다.`;

  return {
    score,
    firstScore,
    secondScore,
    weakestSubject: weakest?.subject ?? null,
    weakestAxis,
    recommendation,
    sampleNote,
  };
}
