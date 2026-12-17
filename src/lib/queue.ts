import type { AppState } from "./types.ts";
import { applyQueueOrder } from "./analysis.ts";

export interface QueueTask {
  id: string;
  title: string;
  detail: string;
  tab: "quiz" | "essay" | "calc" | "cards" | "law";
  done: boolean;
}

/**
 * 오늘 학습 큐를 자동 생성한다.
 * 오답 복습 -> 암기 카드 -> 논술 1문항 -> 1차 신규 풀이 순으로 우선 배치한다.
 * (cards/quiz의 due 계산은 호출 측이 세어 넘긴다: 이 모듈은 순수하게 유지)
 */
export function buildTodayQueue(
  state: AppState,
  today: string,
  counts: { wrongCount: number; dueCardCount: number },
): QueueTask[] {
  const done = new Set(state.completions[today] ?? []);
  const tasks: QueueTask[] = [];

  if (counts.wrongCount > 0) {
    tasks.push({
      id: "wrong-review",
      title: "1차 오답 복습",
      detail: `졸업하지 않은 오답 ${counts.wrongCount}문항 다시 풀기`,
      tab: "quiz",
      done: done.has("wrong-review"),
    });
  }
  if (counts.dueCardCount > 0) {
    tasks.push({
      id: "card-review",
      title: "암기 카드 복습",
      detail: `오늘 복습할 카드 ${counts.dueCardCount}장`,
      tab: "cards",
      done: done.has("card-review"),
    });
  }
  tasks.push({
    id: "essay-1",
    title: "2차 논술 1문항",
    detail:
      state.essays.length > 0
        ? `등록된 논술 ${state.essays.length}문항 중 1문항 답안 작성·채점`
        : "논술 문항을 등록하고 답안 1건을 작성하기",
    tab: "essay",
    done: done.has("essay-1"),
  });
  tasks.push({
    id: "quiz-10",
    title: "1차 기출 풀이",
    detail: `등록 문제 ${state.questions.length}개 중 과목 골라 풀기 (과락 위험 과목 우선)`,
    tab: "quiz",
    done: done.has("quiz-10"),
  });
  tasks.push({
    id: "calc-1",
    title: "계산 연습 1문제",
    detail: "거래사례비교·공시지가·수익환원·원가법 중 1문제를 단계별로 풀기",
    tab: "calc",
    done: done.has("calc-1"),
  });
  tasks.push({
    id: "law-check",
    title: "법령 조문 확인",
    detail: `등록 조문 ${state.statutes.length}개 중 확인 필요 조문 점검·빈칸 학습 1건`,
    tab: "law",
    done: done.has("law-check"),
  });
  return applyQueueOrder(tasks, state.queueOrder);
}

/** 시험일까지 남은 일수. 오늘=0, 지났으면 음수, 날짜가 잘못되면 null. */
export function daysUntil(dateKey: string | undefined, today: string): number | null {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const target = new Date(`${dateKey}T00:00:00`);
  const base = new Date(`${today}T00:00:00`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(base.getTime())) return null;
  return Math.round((target.getTime() - base.getTime()) / 86_400_000);
}

export function ddayLabel(days: number | null): string {
  if (days === null) return "시험일 미설정";
  if (days === 0) return "D-Day";
  return days > 0 ? `D-${days}` : `D+${-days}`;
}
