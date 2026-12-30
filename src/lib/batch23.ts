import type { AppState, QuickNote } from "./types.ts";
import { matchesQuery } from "./search.ts";
import { localDateKey } from "./exam.ts";
import { finalGradeTotal } from "./score.ts";
import { activeWrongQuestions, attemptSource } from "./quiz.ts";
import { isSuspendedCard } from "./cards.ts";

/** 배치 23: 커맨드 팔레트·테마·스마트 세션·빠른 메모·최근 활동·읽어주기 순수 로직 */

export type ThemePref = "system" | "light" | "dark";
export function normalizeThemePref(v: unknown): ThemePref {
  return v === "light" || v === "dark" ? v : "system";
}
export function nextThemePref(p: ThemePref): ThemePref {
  return p === "system" ? "light" : p === "light" ? "dark" : "system";
}
export function themeLabel(p: ThemePref): string {
  return p === "system" ? "시스템" : p === "light" ? "라이트" : "다크";
}
/** data-theme 속성값. system이면 속성 제거(null)로 OS 설정을 따른다. */
export function themeAttr(p: ThemePref): string | null {
  return p === "system" ? null : p;
}

export interface PaletteItem {
  id: string;
  label: string;
  detail: string;
  tab?: string;
  action?: "theme";
  /** 검색 항목 id와 종류(배치 48: 항목까지 이동) */
  targetId?: string;
  targetKind?: string;
}
export const PALETTE_ACTIONS: PaletteItem[] = [
  { id: "tab-today", label: "오늘 학습으로 이동", detail: "콕핏·미션·큐", tab: "today" },
  { id: "tab-quiz", label: "1차 퀴즈로 이동", detail: "객관식·오답", tab: "quiz" },
  { id: "tab-essay", label: "2차 첨삭 채점으로 이동", detail: "논술·자필 첨삭", tab: "essay" },
  { id: "tab-calc", label: "계산 연습으로 이동", detail: "단계별 채점", tab: "calc" },
  { id: "tab-cards", label: "암기 카드로 이동", detail: "FSRS 복습", tab: "cards" },
  { id: "tab-law", label: "법령으로 이동", detail: "조문·빈칸", tab: "law" },
  { id: "tab-tutor", label: "AI 튜터로 이동", detail: "근거 기반 답변·로컬 LLM", tab: "tutor" },
  { id: "tab-stats", label: "성적·모의고사로 이동", detail: "약점 레이더·준비도", tab: "stats" },
  { id: "tab-backup", label: "백업·사용량으로 이동", detail: "내보내기·동기화·연결 상태", tab: "backup" },
  { id: "theme", label: "테마 전환 (시스템→라이트→다크)", detail: "화면 밝기", action: "theme" },
];
export function filterPalette(items: PaletteItem[], query: string): PaletteItem[] {
  const q = query.trim();
  if (!q) return items;
  return items.filter((i) => matchesQuery(`${i.label} ${i.detail}`, q) || i.label.includes(q));
}
/** 방향키 이동 인덱스 순환 */
export function moveIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return 0;
  return ((current + delta) % length + length) % length;
}

export interface SessionStep {
  id: string;
  side: "1차" | "2차" | "공통";
  title: string;
  detail: string;
  minutes: number;
  tab: string;
}
/**
 * 스마트 혼합 복습 세션: 오답·카드·약한 과목(1차)과
 * 답안·목차·조문(2차)을 같은 비중으로 번갈아 배치한다.
 * 기록이 없으면 표본 쌓기 단계로 대체해 약점을 단정하지 않는다.
 */
export function smartSession(state: AppState, today: string): SessionStep[] {
  // 배치 70: 관련 자격 오답은 스마트 세션 우선순위에서 제외(오답 풀과 일치).
  const wrong = activeWrongQuestions(state.questions, state.wrongNotes).length;
  const due = state.cards.filter((c) => c.dueDate <= today && !isSuspendedCard(c)).length; // 배치 74: 유예 카드 제외
  // UTC slice는 한국시간 새벽 답안을 전날로 밀어낸다(배치 29). 현지 날짜로 비교한다.
  const recentAnswers = state.answers.filter((a) => localDateKey(a.createdAt) === today).length;
  const steps: SessionStep[] = [
    {
      id: "s-wrong", side: "1차", tab: "quiz", minutes: 15,
      title: wrong > 0 ? `오답 ${Math.min(wrong, 15)}문항 다시 풀기` : "1차 표본 쌓기 15문항",
      detail: wrong > 0 ? "애매·찍음까지 확실히 맞히면 졸업합니다" : "기록이 쌓이면 약한 과목이 자동으로 잡힙니다",
    },
    {
      id: "s-essay", side: "2차", tab: "essay", minutes: 20,
      title: recentAnswers > 0 ? "오늘 답안 첨삭 다시 보기" : "2차 답안 1문항 작성·첨삭",
      detail: "자필 PDF 업로드가 기본, 법령 근거 항목부터 확인",
    },
    {
      id: "s-cards", side: "공통", tab: "cards", minutes: 10,
      title: due > 0 ? `복습 카드 ${Math.min(due, 30)}장` : "암기 카드 새로 만들기",
      detail: due > 0 ? "FSRS 순서대로, 읽어주기로 귀로도 복습" : "오답·빠진 쟁점에서 자동 생성할 수 있습니다",
    },
    {
      id: "s-calc-law", side: "공통", tab: "calc", minutes: 15,
      title: "계산 연습 + 조문 빈칸",
      detail: "계산 단계 채점 뒤 관련 조문을 빈칸으로 확인",
    },
    {
      id: "s-quiz2", side: "1차", tab: "quiz", minutes: 15,
      title: "약한 과목 집중 15문항",
      detail: "성적 탭 약점 레이더에서 가장 낮은 과목 우선",
    },
    {
      id: "s-outline", side: "2차", tab: "essay", minutes: 10,
      title: "논술 목차 틀 연습",
      detail: "채점기준표로 목차 뼈대를 먼저 세우는 훈련",
    },
  ];
  return steps;
}
export function sessionMinutes(steps: SessionStep[]): number {
  return steps.reduce((s, x) => s + x.minutes, 0);
}
export function sessionBalance(steps: SessionStep[]): { first: number; second: number } {
  return {
    first: steps.filter((s) => s.side === "1차").reduce((a, s) => a + s.minutes, 0),
    second: steps.filter((s) => s.side === "2차").reduce((a, s) => a + s.minutes, 0),
  };
}

export function normalizeQuickNotes(v: unknown): QuickNote[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: QuickNote[] = [];
  for (const raw of v) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const id = typeof r.id === "string" ? r.id.slice(0, 80) : "";
    const text = typeof r.text === "string" ? r.text.trim().slice(0, 2000) : "";
    if (!id || !text || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id, text,
      pinned: r.pinned === true,
      createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
    });
    if (out.length >= 200) break;
  }
  return out;
}
export function sortQuickNotes(notes: QuickNote[]): QuickNote[] {
  return [...notes].sort((a, b) =>
    Number(b.pinned ?? false) - Number(a.pinned ?? false) ||
    b.createdAt.localeCompare(a.createdAt));
}
export function filterQuickNotes(notes: QuickNote[], query: string): QuickNote[] {
  const q = query.trim();
  const sorted = sortQuickNotes(notes);
  if (!q) return sorted;
  return sorted.filter((n) => matchesQuery(n.text, q) || n.text.includes(q));
}

export interface ActivityItem { at: string; kind: string; label: string; tab: string }
/** 풀이 출처 표기 (배치 70): 공식 기출과 연습·관련 자격을 최근 활동에서 구분한다. */
const ATTEMPT_SOURCE_LABEL = {
  official: "공식 기출",
  related: "관련 자격",
  sample: "연습",
  user: "직접 등록",
} as const;
export function recentActivity(state: AppState, limit = 8): ActivityItem[] {
  const questionById = new Map(state.questions.map((q) => [q.id, q]));
  const items: ActivityItem[] = [
    ...state.attempts.map((a) => {
      const source = attemptSource(a, questionById);
      return {
        at: a.at, kind: "1차", tab: "quiz",
        label: `${a.subject}${source ? ` ${ATTEMPT_SOURCE_LABEL[source]}` : ""} ${a.correct ? "정답" : "오답"}`,
      };
    }),
    ...state.answers.map((a) => ({
      at: a.createdAt, kind: "2차", tab: "essay",
      label: a.grade ? `답안 채점 ${Math.round(finalGradeTotal(a.grade))}/${a.grade.maxTotal}점` : "답안 작성",
    })),
    ...(state.calcAttempts ?? []).map((c) => ({
      at: c.at, kind: "계산", tab: "calc",
      label: `${c.kind} ${c.correctSteps}/${c.totalSteps}단계`,
    })),
    ...(state.clozeAttempts ?? []).map((c) => ({
      at: c.at, kind: "조문", tab: "law",
      label: `빈칸 ${c.correct}/${c.total}`,
    })),
    ...(state.mockExams ?? []).map((m) => ({
      at: m.at, kind: "모의", tab: "stats",
      label: `1차 모의 ${m.correct}/${m.total}`,
    })),
    ...(state.studyLogs ?? []).map((l) => ({
      at: `${l.date}T12:00:00`, kind: "공부", tab: "today",
      label: `${l.subject} ${l.minutes}분`,
    })),
  ].filter((i) => i.at);
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, Math.max(0, limit));
}

/** 읽어주기용 텍스트 정리: 마크다운 기호 제거, 길이 제한 */
export function speechText(text: string, max = 600): string {
  const clean = text.replace(/[#>*_`~[\]()]/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max)}… 이하 생략` : clean;
}
