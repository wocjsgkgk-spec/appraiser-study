import { clampPercent } from "./handwriting.ts";
import type {
  AnnotationKind,
  AppState,
  HandwrittenFileMeta,
  PageMemo,
} from "./types.ts";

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

const MEMO_KINDS: AnnotationKind[] = [
  "good",
  "missing",
  "law-error",
  "structure",
  "suggestion",
];

/**
 * 자필 파일 메타데이터를 허용 필드만 남겨 정규화한다.
 * dataUrl·base64 같은 파일 본문이 섞여 들어와도 여기서 버려져
 * localStorage 저장과 JSON 백업에 본문이 남지 않는다.
 */
export function normalizeFileMeta(v: unknown): HandwrittenFileMeta | undefined {
  if (!isRecord(v)) return undefined;
  const name = str(v.name).trim();
  if (!name) return undefined;
  const pageCount = Math.floor(num(v.pageCount));
  return {
    name: name.slice(0, 200),
    mimeType: str(v.mimeType).slice(0, 100),
    sizeBytes: Math.max(0, Math.floor(num(v.sizeBytes))),
    kind: v.kind === "image" ? "image" : "pdf",
    pageCount: pageCount > 0 ? Math.min(999, pageCount) : undefined,
    uploadedAt: str(v.uploadedAt),
    textSource: v.textSource === "pdf-text" ? "pdf-text" : "manual",
  };
}

/** 페이지 첨삭 메모 목록을 정규화한다. 깨진 항목은 버리고 좌표는 0-100으로 자른다. */
export function normalizePageMemos(v: unknown): PageMemo[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const memos = dedupeById(
    v.filter(isRecord).map((m) => ({
      id: str(m.id),
      page: Math.min(999, Math.max(1, Math.floor(num(m.page, 1)))),
      x: clampPercent(num(m.x)),
      y: clampPercent(num(m.y)),
      kind: MEMO_KINDS.includes(m.kind as AnnotationKind)
        ? (m.kind as AnnotationKind)
        : "suggestion",
      text: str(m.text).slice(0, 1000),
      createdAt: str(m.createdAt),
    })),
  ).filter((m) => m.text.trim());
  return memos.length > 0 ? memos : undefined;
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
    (raw.answers ?? []).filter(isRecord).map((a) => stripFileBody({
      ...(a as AppState["answers"][number]),
      id: str(a.id),
      essayId: str(a.essayId),
      text: str(a.text),
      createdAt: str(a.createdAt),
      grade: isRecord(a.grade) ? (a.grade as AppState["answers"][number]["grade"]) : undefined,
      // 자필 답안 확장 필드: 구버전 백업에는 없으므로 없으면 그대로 비운다.
      inputMode:
        a.inputMode === "handwritten" || a.inputMode === "typed"
          ? a.inputMode
          : undefined,
      file: normalizeFileMeta(a.file),
      pageMemos: normalizePageMemos(a.pageMemos),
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
    queueOrder: Array.isArray(data.queueOrder) ? [...new Set(data.queueOrder.filter((v): v is string => typeof v === "string"))].slice(0, 50) : undefined,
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

/** 답안 기록에서 파일 본문으로 보이는 필드를 제거한다. 본문은 어디에도 저장하지 않는다. */
function stripFileBody<T extends Record<string, unknown>>(answer: T): T {
  const next = { ...answer };
  for (const key of ["dataUrl", "base64", "fileBody", "fileData", "blob"]) {
    delete next[key];
  }
  return next;
}

export function exportState(state: AppState): string {
  // 자필 답안 파일 본문은 백업 JSON에 포함되지 않는다.
  // 메타데이터·첨삭 메모·채점 텍스트만 나가도록 내보낼 때 한 번 더 거른다.
  const safe: AppState = {
    ...state,
    answers: state.answers.map((a) =>
      stripFileBody({
        ...a,
        file: normalizeFileMeta(a.file),
        pageMemos: normalizePageMemos(a.pageMemos),
      }),
    ),
  };
  return JSON.stringify(safe, null, 2);
}

/** 카드 목록을 Anki 등에서 가져올 수 있는 TSV(앞면/뒷면/종류)로 만든다. */
export function cardsToTsv(cards: AppState["cards"]): string {
  const clean = (v: string) => v.replace(/[\t\r\n]+/g, " ").trim();
  return cards.map((c) => `${clean(c.front)}\t${clean(c.back)}\t${clean(c.kind)}`).join("\n");
}
