import { rankSnippets, type KnowledgeSnippet, type RankedSnippet } from "./tutor.ts";
import { shuffled } from "./quiz.ts";
import type { AppState, Question, Subject1 } from "./types.ts";

/**
 * 배치 39: 튜터 근거 누락·퀴즈 필터 일관성·세션 진행 표시.
 *
 * 감사 발견: 튜터 근거를 조문→카드→1차→2차 순으로 쌓고 300건에서
 * 잘라, 자료가 늘어난 뒤에는 2차 문항이 근거에서 통째로 빠졌다
 * (조문 163 + 카드 96 + 1차 91 = 350건 > 300). 이제 전체를
 * 브라우저에서 순위화하고 관련 상위만 서버로 보낸다.
 */

export function buildKnowledgeSnippets(state: AppState): KnowledgeSnippet[] {
  const list: KnowledgeSnippet[] = [];
  for (const s of state.statutes) {
    list.push({
      id: s.id,
      kind: "조문",
      title: `${s.lawName} ${s.article}`,
      body: s.body,
      meta: s.revisedAt ? `개정일 ${s.revisedAt}` : undefined,
    });
  }
  for (const c of state.cards) {
    list.push({ id: c.id, kind: "암기 카드", title: c.front, body: c.back });
  }
  for (const q of state.questions) {
    list.push({
      id: q.id,
      kind: "1차 문제",
      title: `${q.subject} 문제`,
      body: `${q.stem}\n해설: ${q.explanation}`,
    });
  }
  for (const e of state.essays) {
    list.push({
      id: e.id,
      kind: "2차 문제",
      title: e.title,
      body: `${e.prompt}${e.modelAnswer ? `\n모범답안: ${e.modelAnswer}` : ""}`,
    });
  }
  return list;
}

export function snippetKindCounts(
  snippets: KnowledgeSnippet[],
): Record<KnowledgeSnippet["kind"], number> {
  const counts: Record<KnowledgeSnippet["kind"], number> = {
    "조문": 0, "암기 카드": 0, "1차 문제": 0, "2차 문제": 0,
  };
  for (const s of snippets) counts[s.kind] += 1;
  return counts;
}

/** 전체 근거에서 관련 상위만 골라 서버로 보낸다(종류와 무관하게 순위 기준). */
export function selectTutorSnippets(
  question: string,
  snippets: KnowledgeSnippet[],
): RankedSnippet[] {
  return rankSnippets(question, snippets, 8);
}

export type QuizMode = "all" | "wrong" | "bookmark" | "random" | "uncertain" | "related" | Subject1;

/**
 * 퀴즈 풀 구성. 단원·연도 필터는 오답·다시 볼 문제·애매했던 문제
 * 모드에도 똑같이 적용한다(이전에는 전체·무작위·과목 모드에만 걸렸다).
 */
export function quizPool(args: {
  mode: QuizMode;
  questions: Question[];
  wrong: Question[];
  bookmark: Question[];
  uncertain: Question[];
  unitFilter: string;
  yearFilter: string;
  shuffleSeed: number;
}): Question[] {
  const applyFilters = (list: Question[]) =>
    list.filter(
      (q) =>
        (!args.unitFilter || q.unit === args.unitFilter) &&
        (!args.yearFilter || q.year === Number(args.yearFilter)),
    );
  switch (args.mode) {
    case "wrong":
      return applyFilters(args.wrong);
    case "bookmark":
      return applyFilters(args.bookmark);
    case "uncertain":
      return applyFilters(args.uncertain);
    case "related":
      // 배치 59: 관련 자격 기출은 감정평가사 기출과 섞지 않고 따로 푼다.
      return applyFilters(args.questions).filter((q) => q.source === "related");
    case "random":
      return shuffled(applyFilters(args.questions).filter((q) => q.source !== "related"), args.shuffleSeed);
    case "all":
      return applyFilters(args.questions).filter((q) => q.source !== "related");
    default:
      return applyFilters(args.questions).filter((q) => q.subject === args.mode && q.source !== "related");
  }
}

export function quizModeLabel(mode: QuizMode): string {
  switch (mode) {
    case "all": return "전체";
    case "wrong": return "오답만 다시 풀기";
    case "bookmark": return "다시 볼 문제";
    case "uncertain": return "애매했던 문제";
    case "random": return "무작위";
    case "related": return "관련 자격 기출";
    default: return mode;
  }
}

/** 접힌 필터 요약: 지금 어떤 조건으로 풀고 있는지 한 줄로 보여준다. */
export function quizFilterSummary(args: {
  mode: QuizMode;
  poolCount: number;
  unitFilter: string;
  yearFilter: string;
  shuffleChoices: boolean;
}): string {
  const parts = [`${quizModeLabel(args.mode)} ${args.poolCount}문항`];
  if (args.unitFilter) parts.push(`단원 ${args.unitFilter}`);
  if (args.yearFilter) parts.push(`${args.yearFilter}년`);
  parts.push(args.shuffleChoices ? "보기 섞기 켜짐" : "보기 섞기 꺼짐");
  return parts.join(" · ");
}

export interface QuizSession {
  total: number;
  correct: number;
  rate: number | null;
}

export function quizSessionSummary(total: number, correct: number): QuizSession {
  const t = Math.max(0, Math.floor(total));
  const c = Math.min(t, Math.max(0, Math.floor(correct)));
  return { total: t, correct: c, rate: t > 0 ? Math.round((c / t) * 100) : null };
}

/** 풀 안 위치 진행률(0~100). 빈 풀이면 0. */
export function quizProgressPercent(index: number, poolLength: number): number {
  if (poolLength <= 0) return 0;
  const pos = Math.min(Math.max(index + 1, 1), poolLength);
  return Math.round((pos / poolLength) * 100);
}
