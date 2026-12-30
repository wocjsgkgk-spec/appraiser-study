import type { AppState } from "./types.ts";
import { applyQueueOrder } from "./analysis.ts";
import { englishDaysLeft } from "./planner.ts";
import { subjectStats } from "./quiz.ts";
import { daysUntilDate, dueReminders } from "./schedule.ts";

export interface QueueTask {
  id: string;
  title: string;
  detail: string;
  tab: "today" | "quiz" | "essay" | "calc" | "cards" | "law" | "stats" | "backup";
  /** 목적지 액션(배치 71): 퀴즈 모드까지 지정해 바로 그 풀로 간다 */
  quizMode?: string;
  done: boolean;
  /** 예상 소요 시간(분) */
  minutes: number;
  /** 어제 못 끝내 이월된 과제 */
  carriedOver?: boolean;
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
      detail: `오늘 복습 기한이 된 오답 ${counts.wrongCount}문항 다시 풀기`,
      tab: "quiz",
      quizMode: "wrong",
      done: done.has("wrong-review"),
      minutes: Math.min(40, Math.max(5, counts.wrongCount * 2)),
    });
  }
  if (counts.dueCardCount > 0) {
    tasks.push({
      id: "card-review",
      title: "암기 카드 복습",
      detail: `오늘 복습할 카드 ${counts.dueCardCount}장`,
      tab: "cards",
      done: done.has("card-review"),
      minutes: Math.min(30, Math.max(5, counts.dueCardCount)),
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
    minutes: 50,
  });
  // 표본 5문항 미만 과목은 약하다고 단정하지 않는다(미션·레이더와 같은 기준).
  const weakest = subjectStats(state.attempts, state.questions)
    .filter((s) => s.accuracy !== null && s.total >= 5)
    .sort((a, b) => (a.accuracy ?? 100) - (b.accuracy ?? 100))[0];
  tasks.push({
    id: "quiz-10",
    title: "1차 기출 풀이",
    detail: weakest
      ? `감정평가사 문제 ${state.questions.filter((q) => q.source !== "related").length}개 · 가장 약한 ${weakest.subject}(${weakest.accuracy}%)부터 풀기`
      : `감정평가사 문제 ${state.questions.filter((q) => q.source !== "related").length}개 중 과목 골라 풀기 (과락 위험 과목 우선)`,
    tab: "quiz",
    quizMode: weakest ? weakest.subject : undefined,
    done: done.has("quiz-10"),
    minutes: 20,
  });
  tasks.push({
    id: "calc-1",
    title: "계산 연습 1문제",
    detail: "거래사례비교·공시지가·수익환원·원가법 중 1문제를 단계별로 풀기",
    tab: "calc",
    done: done.has("calc-1"),
    minutes: 15,
  });
  tasks.push({
    id: "law-check",
    title: "법령 조문 확인",
    detail: `등록 조문 ${state.statutes.length}개 중 확인 필요 조문 점검·빈칸 학습 1건`,
    tab: "law",
    done: done.has("law-check"),
    minutes: 10,
  });
  // 영어 만료 임박(90일 이내)·백업 오래됨(14일 초과)은 큐에 경고 과제로 올린다 (PRD 6.11·6.13)
  const engLeft = englishDaysLeft(state, today);
  if (engLeft !== null && engLeft <= 90) {
    tasks.push({
      id: "english-expiry",
      title: engLeft < 0 ? "영어 성적 만료 — 재응시 필요" : "영어 성적 만료 임박",
      detail: engLeft < 0 ? "유효기간이 지났습니다. 재응시 일정을 잡으세요." : `유효기간 ${engLeft}일 남음. 재응시 일정을 확인하세요.`,
      tab: "stats",
      done: done.has("english-expiry"),
      minutes: 5,
    });
  }
  const hasActivity =
    state.attempts.length + state.answers.length + (state.studyLogs?.length ?? 0) > 0;
  if (!state.lastBackupAt && hasActivity) {
    // 한 번도 백업하지 않은 경우에도 경고한다(기록이 쌓인 뒤에만).
    tasks.push({
      id: "backup-due",
      title: "데이터 백업하기",
      detail: "아직 백업한 적이 없습니다. JSON을 내보내 보관하세요.",
      tab: "backup",
      done: done.has("backup-due"),
      minutes: 2,
    });
  } else if (state.lastBackupAt) {
    const days = Math.floor((new Date(`${today}T00:00:00`).getTime() - new Date(state.lastBackupAt).getTime()) / 86_400_000);
    if (days >= 14) {
      tasks.push({
        id: "backup-due",
        title: "데이터 백업하기",
        detail: `마지막 백업 후 ${days}일 지났습니다. JSON을 내보내 보관하세요.`,
        tab: "backup",
        done: done.has("backup-due"),
        minutes: 2,
      });
    }
  }
  // 접수·시험 등 가까운 일정은 큐 맨 앞에 경고 과제로 올린다 (알림 기준일 이내)
  const remindDays = state.examDates?.remindDays ?? 7;
  for (const m of dueReminders(state.examDates, today, remindDays)) {
    const when = m.status === "ongoing"
      ? `진행 중, ${m.endDate}까지`
      : m.daysLeft === 0 ? "오늘입니다" : `${m.daysLeft}일 남았습니다`;
    tasks.unshift({
      id: `milestone-${m.id}`,
      title: `${m.label} ${m.status === "ongoing" ? "진행 중" : m.daysLeft === 0 ? "오늘" : `D-${m.daysLeft}`}`,
      detail: `${m.date}${m.endDate ? `~${m.endDate}` : ""} · ${when}. 공고로 최종 확인하세요.`,
      tab: "today",
      done: done.has(`milestone-${m.id}`),
      minutes: 5,
    });
  }
  // 어제 큐에 있었지만 완료하지 못한 과제는 이월 표시 (하루 분량 상한은 예상 시간 합으로 확인)
  const yesterday = new Date(`${today}T00:00:00`);
  yesterday.setDate(yesterday.getDate() - 1);
  const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
  const yDone = new Set(state.completions[yKey] ?? []);
  const hadYesterday = Object.prototype.hasOwnProperty.call(state.completions, yKey);
  for (const t of tasks) {
    if (hadYesterday && !yDone.has(t.id) && !t.done) t.carriedOver = true;
  }
  return applyQueueOrder(tasks, state.queueOrder);
}

/** 시험일까지 남은 일수. 오늘=0, 지났으면 음수, 날짜가 잘못되면 null. */
export function daysUntil(dateKey: string | undefined, today: string): number | null {
  return daysUntilDate(dateKey, today);
}

export function ddayLabel(days: number | null): string {
  if (days === null) return "시험일 미설정";
  if (days === 0) return "D-Day";
  return days > 0 ? `D-${days}` : `D+${-days}`;
}
