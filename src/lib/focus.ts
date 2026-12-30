import { essaySubjectRates, weakRubrics } from "./analysis.ts";
import { dueCards } from "./cards.ts";
import { activeWrongQuestions, subjectStats } from "./quiz.ts";
import type { AppState } from "./types.ts";

export interface FocusTask {
  side: "1차" | "2차" | "공통";
  title: string;
  detail: string;
  tab: string;
}

/**
 * 지금 집중할 과제를 1차와 2차 같은 비중으로 뽑는다.
 * 기록이 부족하면 약점을 단정하지 않고 표본을 쌓는 과제를 먼저 낸다.
 * 합격 예측이 아니라 기록 기반 우선순위다.
 */
export function focusPlan(state: AppState, today: string): FocusTask[] {
  const tasks: FocusTask[] = [];

  const stats = subjectStats(state.attempts, state.questions);
  const sampled = stats.filter((s) => s.total >= 5 && s.accuracy !== null);
  const weakest = [...sampled].sort((a, b) => (a.accuracy ?? 100) - (b.accuracy ?? 100))[0];
  const activeWrong = activeWrongQuestions(state.questions, state.wrongNotes).length; // 배치 74: 관련 자격·삭제 문항 제외 기준 통일
  if (weakest) {
    tasks.push({
      side: "1차",
      title: `${weakest.subject} 집중 복습`,
      detail: `정답률 ${weakest.accuracy}% (${weakest.total}문항)${weakest.failRisk ? " · 과락 위험 구간" : ""}. 오답부터 다시 풀어보세요.`,
      tab: "quiz",
    });
  } else {
    tasks.push({
      side: "1차",
      title: "1차 과목별 표본 쌓기",
      detail: "과목당 5문항 이상 풀면 약한 과목을 정확히 짚을 수 있습니다.",
      tab: "quiz",
    });
  }
  if (activeWrong > 0) {
    tasks.push({
      side: "1차",
      title: `졸업 전 오답 ${activeWrong}문항 정리`,
      detail: "확실히 맞힐 때까지 오답 노트에 남습니다. 애매·찍음으로 맞힌 문제도 포함됩니다.",
      tab: "quiz",
    });
  }

  const weak = weakRubrics(state.answers, 1)[0];
  const subjectRates = essaySubjectRates(state.essays, state.answers)
    .filter((r) => r.rate !== null && r.count >= 2)
    .sort((a, b) => (a.rate ?? 100) - (b.rate ?? 100));
  if (weak) {
    tasks.push({
      side: "2차",
      title: `논술 약점 「${weak.name}」 보완`,
      detail: `득점률 ${weak.rate}% (${weak.count}회 채점, ${weak.axis === "law" ? "법령 근거" : "AI 판단"} 축). 다음 답안에서 이 항목을 먼저 챙기세요.`,
      tab: "essay",
    });
  } else {
    tasks.push({
      side: "2차",
      title: "2차 채점 표본 쌓기",
      detail: "답안을 채점하면 항목별 약점이 표시됩니다. 자필 답안 업로드가 기본입니다.",
      tab: "essay",
    });
  }
  if (subjectRates[0]) {
    tasks.push({
      side: "2차",
      title: `${subjectRates[0].subject} 답안 1문항 더 쓰기`,
      detail: `과목 득점률 ${subjectRates[0].rate}% (${subjectRates[0].count}회 채점)로 2차 중 가장 낮습니다.`,
      tab: "essay",
    });
  }

  const due = dueCards(state.cards, today).length;
  if (due > 0) {
    tasks.push({
      side: "공통",
      title: `복습할 암기 카드 ${due}장`,
      detail: "기한이 된 카드부터 오늘 분량만큼 나눠 복습하세요.",
      tab: "cards",
    });
  }
  return tasks;
}
