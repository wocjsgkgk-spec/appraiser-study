import type { AppState } from "./types.ts";

const ARRAY_KEYS = [
  "questions",
  "attempts",
  "wrongNotes",
  "essays",
  "answers",
  "cards",
  "statutes",
  "usage",
] as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/** id가 있는 항목만 남기고 중복 id는 첫 항목만 유지한다. */
function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

/**
 * 가져오기 JSON이 AppState 형태인지 검증하고, 깨진 항목은 걸러내 정규화한다.
 * 형식이 전혀 다르면 오류 메시지를 던진다. (부분 손상 백업도 최대한 살린다)
 */
export function parseImportedState(json: string): AppState {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("JSON 형식이 아닙니다.");
  }
  if (!isRecord(data)) {
    throw new Error("백업 데이터 형식이 아닙니다.");
  }
  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(data[key])) {
      throw new Error(`백업 데이터에 ${key} 목록이 없습니다.`);
    }
  }
  if (!isRecord(data.completions)) {
    throw new Error("백업 데이터에 completions가 없습니다.");
  }

  const raw = data as unknown as AppState;
  const completions: Record<string, string[]> = {};
  for (const [date, ids] of Object.entries(data.completions)) {
    if (Array.isArray(ids)) {
      completions[date] = ids.filter((id): id is string => typeof id === "string");
    }
  }

  const questions = dedupeById(
    (raw.questions ?? []).filter(isRecord).map((q) => ({
      ...(q as AppState["questions"][number]),
      id: str(q.id),
      stem: str(q.stem),
      choices: Array.isArray(q.choices)
        ? q.choices.map((c) => str(c))
        : ["", "", "", "", ""],
      answerIndex: Math.min(4, Math.max(0, Math.floor(num(q.answerIndex)))),
      explanation: str(q.explanation),
      bookmarked: q.bookmarked === true,
    })),
  ).filter((q) => q.stem);

  const cards = dedupeById(
    (raw.cards ?? []).filter(isRecord).map((c) => {
      const card = { ...(c as AppState["cards"][number]) };
      card.id = str(c.id);
      card.front = str(c.front);
      card.back = str(c.back);
      card.intervalDays = Math.max(1, num(c.intervalDays, 1));
      card.dueDate = /^\d{4}-\d{2}-\d{2}$/.test(str(c.dueDate))
        ? str(c.dueDate)
        : "1970-01-01";
      card.reviews = Math.max(0, Math.floor(num(c.reviews)));
      // 깨진 FSRS 상태는 버리고 다음 복습 때 초기화한다.
      const f = c.fsrs;
      card.fsrs =
        isRecord(f) &&
        Number.isFinite(f.stability) &&
        Number.isFinite(f.difficulty) &&
        typeof f.state === "number" &&
        f.state >= 0 &&
        f.state <= 3
          ? {
              stability: num(f.stability),
              difficulty: num(f.difficulty),
              state: Math.floor(num(f.state)),
              lapses: Math.max(0, Math.floor(num(f.lapses))),
              lastReview: typeof f.lastReview === "string" ? f.lastReview : undefined,
            }
          : undefined;
      return card;
    }),
  ).filter((c) => c.front);

  const essays = dedupeById(
    (raw.essays ?? []).filter(isRecord).map((e) => ({
      ...(e as AppState["essays"][number]),
      id: str(e.id),
      title: str(e.title),
      prompt: str(e.prompt),
      rubric: Array.isArray(e.rubric)
        ? e.rubric.filter(isRecord).map((r) => ({
            id: str(r.id),
            name: str(r.name),
            maxScore: Math.max(0, num(r.maxScore)),
            axis: r.axis === "law" ? ("law" as const) : ("ai" as const),
            keywords: Array.isArray(r.keywords)
              ? r.keywords.filter((k): k is string => typeof k === "string")
              : [],
            legalBasis: typeof r.legalBasis === "string" ? r.legalBasis : undefined,
          }))
        : [],
    })),
  ).filter((e) => e.title && e.rubric.length > 0);

  const answers = dedupeById(
    (raw.answers ?? []).filter(isRecord).map((a) => ({
      ...(a as AppState["answers"][number]),
      id: str(a.id),
      essayId: str(a.essayId),
      text: str(a.text),
      createdAt: str(a.createdAt),
      grade: isRecord(a.grade) ? (a.grade as AppState["answers"][number]["grade"]) : undefined,
    })),
  );

  const examDates = isRecord(data.examDates)
    ? {
        first: /^\d{4}-\d{2}-\d{2}$/.test(str(data.examDates.first))
          ? str(data.examDates.first)
          : undefined,
        second: /^\d{4}-\d{2}-\d{2}$/.test(str(data.examDates.second))
          ? str(data.examDates.second)
          : undefined,
      }
    : undefined;

  return {
    version: 1,
    questions,
    attempts: dedupeById((raw.attempts ?? []).filter(isRecord) as AppState["attempts"]),
    wrongNotes: (raw.wrongNotes ?? []).filter(
      (n) => isRecord(n) && typeof n.questionId === "string",
    ) as AppState["wrongNotes"],
    essays,
    answers,
    cards,
    statutes: dedupeById((raw.statutes ?? []).filter(isRecord) as AppState["statutes"]),
    usage: dedupeById((raw.usage ?? []).filter(isRecord) as AppState["usage"]),
    completions,
    // 구버전 백업 호환: 나중에 추가된 목록은 없으면 빈 배열로 채운다.
    mockExams: Array.isArray(raw.mockExams) ? raw.mockExams.filter(isRecord) as AppState["mockExams"] : [],
    essayMocks: Array.isArray(raw.essayMocks) ? raw.essayMocks.filter(isRecord) as AppState["essayMocks"] : [],
    calcAttempts: Array.isArray(raw.calcAttempts) ? raw.calcAttempts.filter(isRecord) as AppState["calcAttempts"] : [],
    clozeAttempts: Array.isArray(raw.clozeAttempts) ? raw.clozeAttempts.filter(isRecord) as AppState["clozeAttempts"] : [],
    examDates,
    studyGoals: isRecord(data.studyGoals)
      ? {
          weeklyFirst: Math.max(1, Math.floor(num(data.studyGoals.weeklyFirst, 70))),
          weeklySecond: Math.max(1, Math.floor(num(data.studyGoals.weeklySecond, 7))),
          dailyMinutes: Math.max(0, Math.floor(num(data.studyGoals.dailyMinutes, 60))),
        }
      : undefined,
    englishScore: isRecord(data.englishScore)
      ? {
          test: str(data.englishScore.test) || undefined,
          score: num(data.englishScore.score) || undefined,
          target: num(data.englishScore.target) || undefined,
          expiresAt: /^\d{4}-\d{2}-\d{2}$/.test(str(data.englishScore.expiresAt))
            ? str(data.englishScore.expiresAt)
            : undefined,
        }
      : undefined,
  };
}

export function exportState(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

/** 카드 목록을 Anki 등에서 가져올 수 있는 TSV(앞면/뒷면/종류)로 만든다. */
export function cardsToTsv(cards: AppState["cards"]): string {
  const clean = (v: string) => v.replace(/[\t\r\n]+/g, " ").trim();
  return cards.map((c) => `${clean(c.front)}\t${clean(c.back)}\t${clean(c.kind)}`).join("\n");
}
