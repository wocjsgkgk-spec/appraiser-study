import { normalizePageMemos, normalizePageStrokes } from "./handwriting.ts";

export { normalizePageMemos, normalizePageStrokes };
import { normalizeQuickNotes } from "./batch23.ts";
import { normalizePlanChecks } from "./batch24.ts";
import { checkBackupShape } from "./batch25.ts";
import { isValidDateKey } from "./batch30.ts";
import { clampNumber } from "./batch31.ts";
import { unwrapBackup } from "./batch71.ts";
import {
  isLegacyPackCardId,
  isPackItemId,
  MAX_PACK_TOMBSTONES,
  stablePackCardId,
} from "./batch48.ts";
import {
  SUBJECTS_1,
  SUBJECTS_2,
  WRONG_REASONS,
  type AnnotationKind,
  type AppState,
  type HandwrittenFileMeta,
  type Subject1,
  type Subject2,
  type WrongReason,
} from "./types.ts";

/** 법령 출처 URL은 http/https만 허용한다(javascript: 등 차단). */
export function safeSourceUrl(v: unknown): string {
  const url = typeof v === "string" ? v.trim().slice(0, 500) : "";
  return /^https?:\/\//i.test(url) ? url : "";
}

function subject1(v: unknown): Subject1 {
  return SUBJECTS_1.includes(v as Subject1) ? (v as Subject1) : SUBJECTS_1[0];
}
function subject2(v: unknown): Subject2 {
  return SUBJECTS_2.includes(v as Subject2) ? (v as Subject2) : SUBJECTS_2[0];
}

/**
 * 시각 문자열이 실제 날짜인지 본다. "2026-02-30"처럼 날짜 모양이지만
 * 없는 날짜는 Date.parse가 다음 달로 넘기므로 따로 차단한다(배치 37).
 */
function isValidTimestamp(v: string): boolean {
  if (isValidDateKey(v)) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  return !Number.isNaN(Date.parse(v));
}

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
    sizeBytes: Math.floor(clampNumber(v.sizeBytes, 0, 2_000_000_000, 0)),
    kind: v.kind === "image" ? "image" : "pdf",
    pageCount: pageCount > 0 ? Math.min(999, pageCount) : undefined,
    uploadedAt: str(v.uploadedAt),
    textSource: v.textSource === "pdf-text" ? "pdf-text" : "manual",
    hash: typeof v.hash === "string" && /^[0-9a-f]{64}$/.test(v.hash) ? v.hash : undefined,
  };
}

/**
 * 가져오기 JSON이 AppState 형태인지 검증하고, 깨진 항목은 걸러내 정규화한다.
 * 형식이 전혀 다르면 오류 메시지를 던진다. (부분 손상 백업도 최대한 살린다)
 */
/** 채점 결과를 방어적으로 정규화한다. 깨진 항목은 버리고 숫자는 범위로 자른다. */
function normalizeGrade(v: unknown): AppState["answers"][number]["grade"] {
  if (!isRecord(v) || !Array.isArray(v.items)) return undefined;
  const items = v.items.filter(isRecord).slice(0, 100).map((i) => {
    const maxScore = clampNumber(i.maxScore, 0, 1000, 0);
    return {
      rubricId: str(i.rubricId).slice(0, 100), name: str(i.name).slice(0, 100),
      axis: i.axis === "law" ? ("law" as const) : ("ai" as const),
      score: Math.max(0, Math.min(maxScore, num(i.score))), maxScore,
      reason: str(i.reason).slice(0, 2000),
      legalBasis: typeof i.legalBasis === "string" ? i.legalBasis.slice(0, 500) : undefined,
      missingKeywords: Array.isArray(i.missingKeywords) ? i.missingKeywords.filter((k): k is string => typeof k === "string").slice(0, 50).map((k) => k.slice(0, 100)) : [],
      needsCheck: i.needsCheck === true ? true : undefined,
      adjustedScore: typeof i.adjustedScore === "number" && Number.isFinite(i.adjustedScore)
        ? Math.max(0, Math.min(maxScore, i.adjustedScore)) : undefined,
      adjustReason: typeof i.adjustReason === "string" ? i.adjustReason.slice(0, 500) : undefined,
    };
  });
  if (items.length === 0) return undefined;
  const annotations = Array.isArray(v.annotations)
    ? v.annotations.filter(isRecord).slice(0, 200).map((a) => ({
        paragraphIndex: Math.max(-1, Math.min(999, Math.floor(num(a.paragraphIndex, -1)))),
        kind: MEMO_KINDS.includes(a.kind as AnnotationKind) ? (a.kind as AnnotationKind) : ("structure" as const),
        axis: a.axis === "law" ? ("law" as const) : ("ai" as const),
        text: str(a.text).slice(0, 2000),
        suggestion: typeof a.suggestion === "string" ? a.suggestion.slice(0, 1000) : undefined,
        scoreImpact: Math.max(-100, Math.min(100, num(a.scoreImpact))),
        needsCheck: a.needsCheck === true,
        verdict: (["accept", "rebut", "hold"].includes(String(a.verdict)) ? a.verdict : undefined) as "accept" | "rebut" | "hold" | undefined,
        verdictReason: typeof a.verdictReason === "string" ? a.verdictReason.slice(0, 500) : undefined,
      })).filter((a) => a.text)
    : [];
  const maxTotal = items.reduce((s, i) => s + i.maxScore, 0);
  return {
    // 총점은 조정 전 원점수 합으로 다시 계산한다(배치 30).
    // 조정 점수를 섞으면 가져오기 뒤 "원점수" 표시가 조정 총점으로 오염된다.
    // 최종 총점은 finalGradeTotal이 조정 점수를 반영해 따로 계산한다.
    total: Math.round(items.reduce((s, i) => s + i.score, 0) * 10) / 10,
    maxTotal,
    items, annotations, summary: str(v.summary).slice(0, 5000), provider: str(v.provider, "rule-based").slice(0, 50),
    referenceOnly: v.referenceOnly !== false, gradedAt: str(v.gradedAt),
  };
}

export function parseImportedState(json: string): AppState {
  // 배치 71: 초안 포함 봉투 백업이면 상태 본문만 꺼내 읽는다.
  // 구버전 백업(상태만 있는 JSON)은 그대로 통과한다.
  const { stateJson } = unwrapBackup(json);
  let data: unknown;
  try {
    data = JSON.parse(stateJson);
  } catch {
    throw new Error("JSON 형식이 아닙니다.");
  }
  if (!isRecord(data)) {
    throw new Error("백업 데이터 형식이 아닙니다.");
  }
  // valibot 사전 점검: 무엇이 빠졌는지 한국어로 알려준다.
  const check = checkBackupShape(data);
  if (!check.ok) {
    throw new Error(`백업 구조 점검 실패: ${check.problems.join(" ")}`);
  }

  const raw = data as unknown as AppState;
  const completions: Record<string, string[]> = {};
  for (const [date, ids] of Object.entries(data.completions as Record<string, unknown>)) {
    if (isValidDateKey(date) && Array.isArray(ids)) {
      completions[date] = [
        ...new Set(ids.filter((id): id is string => typeof id === "string").map((id) => id.slice(0, 80))),
      ].slice(0, 50);
    }
  }
  // 배치 22 오늘의 미션 체크. 구버전 백업에는 없으므로 없으면 빈 기록으로 채운다.
  const missionCompletions: Record<string, string[]> = {};
  if (isRecord(data.missionCompletions)) {
    for (const [date, ids] of Object.entries(data.missionCompletions)) {
      if (isValidDateKey(date) && Array.isArray(ids)) {
        missionCompletions[date] = [
          ...new Set(ids.filter((id): id is string => typeof id === "string").map((id) => id.slice(0, 60))),
        ].slice(0, 20);
      }
    }
  }

  const questions = dedupeById(
    (raw.questions ?? []).filter(isRecord).map((q) => ({
      id: str(q.id).slice(0, 100),
      subject: subject1(q.subject),
      stem: str(q.stem).slice(0, 10000),
      // 보기는 정확히 5개로 맞춘다(부족하면 빈 칸, 넘치면 자른다).
      choices: Array.from({ length: 5 }, (_, i) =>
        Array.isArray(q.choices) ? str(q.choices[i]).slice(0, 2000) : "",
      ),
      answerIndex: Math.min(4, Math.max(0, Math.floor(num(q.answerIndex)))),
      explanation: str(q.explanation).slice(0, 10000),
      source: q.source === "sample" ? ("sample" as const) : q.source === "official" ? ("official" as const) : q.source === "related" ? ("related" as const) : ("user" as const),
      acceptedAnswers: Array.isArray(q.acceptedAnswers) ? [...new Set(q.acceptedAnswers.filter((a): a is number => Number.isInteger(a) && a >= 0 && a <= 4))] : undefined,
      examRound: num(q.examRound) > 0 ? Math.floor(num(q.examRound)) : undefined,
      examNumber: num(q.examNumber) > 0 ? Math.floor(num(q.examNumber)) : undefined,
      needsOriginal: q.needsOriginal === true ? true : undefined,
      createdAt: str(q.createdAt),
      bookmarked: q.bookmarked === true,
      unit: typeof q.unit === "string" ? q.unit.slice(0, 50) : undefined,
      year: num(q.year) >= 1990 && num(q.year) <= 2100 ? Math.floor(num(q.year)) : undefined,
      difficulty: (["하", "중", "상"].includes(String(q.difficulty)) ? q.difficulty : undefined) as AppState["questions"][number]["difficulty"],
      sourceMemo: typeof q.sourceMemo === "string" ? q.sourceMemo.slice(0, 500) : undefined,
    })),
  ).filter((q) => q.stem);

  // 카드도 허용 필드만 남긴다(배치 30). 스프레드로 임의 필드(dataUrl 등)가
  // 저장·백업에 잔존하던 구멍을 막는다.
  const normalizedCards = dedupeById(
    (raw.cards ?? []).filter(isRecord).map((c) => {
      const f = c.fsrs;
      return {
        id: str(c.id).slice(0, 100),
        front: str(c.front).slice(0, 5000),
        back: str(c.back).slice(0, 10000),
        kind: str(c.kind).slice(0, 50) || "일반",
        intervalDays: Math.floor(clampNumber(c.intervalDays, 1, 3650, 1)),
        // 배치 71: 구버전 유예 센티넬(9999-12-31)은 suspended 필드로 옮기고
        // 기한은 오늘 이전 날짜로 되돌려 해제 시 바로 큐에 오게 한다.
        dueDate:
          typeof c.dueDate === "string" && c.dueDate >= "9999-12-31"
            ? "1970-01-01"
            : isValidDateKey(c.dueDate) ? (c.dueDate as string) : "1970-01-01",
        suspended:
          c.suspended === true ||
          (typeof c.dueDate === "string" && c.dueDate >= "9999-12-31")
            ? true
            : undefined,
        reviews: Math.floor(clampNumber(c.reviews, 0, 100000, 0)),
        lastRating: (["unknown", "vague", "known"].includes(String(c.lastRating)) ? c.lastRating : undefined) as AppState["cards"][number]["lastRating"],
        createdAt: str(c.createdAt),
        // 깨진 FSRS 상태는 버리고 다음 복습 때 초기화한다.
        fsrs:
          isRecord(f) &&
          Number.isFinite(f.stability) &&
          Number.isFinite(f.difficulty) &&
          typeof f.state === "number" &&
          f.state >= 0 &&
          f.state <= 3
            ? {
                // FSRS 상태 범위 밖 값(음수 안정도 등)은 다음 복습 계산을 깨뜨린다(배치 31).
                stability: clampNumber(f.stability, 0.01, 36500, 1),
                difficulty: clampNumber(f.difficulty, 1, 10, 5),
                state: Math.floor(num(f.state)),
                lapses: Math.floor(clampNumber(f.lapses, 0, 100000, 0)),
                lastReview: typeof f.lastReview === "string" ? f.lastReview : undefined,
              }
            : undefined,
      };
    }),
  ).filter((c) => c.front);

  // 배치 79: 레거시 인덱스 팩 카드 ID(public-card-N)를 앞면 해시
  // 안정 ID로 옮긴다. 로드·가져오기·동기화 다운로드가 모두 이
  // 정규화를 거치므로 기기 간 ID가 수렴하고, 팩 중간 삽입에도
  // 복습 진행이 어긋나지 않는다. 앞면을 고친 카드는 고친 앞면
  // 해시가 되며, 팩 병합의 지문 매칭이 정체를 이어받는다.
  // 이미 같은 안정 ID 카드가 있으면(중복 앞면) 옮기지 않는다.
  const cardIdRemap = new Map<string, string>();
  const takenCardIds = new Set(normalizedCards.map((c) => c.id));
  const cards = normalizedCards.map((c) => {
    if (!isLegacyPackCardId(c.id)) return c;
    const stableId = stablePackCardId(c.front);
    if (takenCardIds.has(stableId)) return c;
    takenCardIds.add(stableId);
    cardIdRemap.set(c.id, stableId);
    return { ...c, id: stableId };
  });

  const essays = dedupeById(
    (raw.essays ?? []).filter(isRecord).map((e) => ({
      id: str(e.id).slice(0, 100),
      subject: subject2(e.subject),
      title: str(e.title).slice(0, 500),
      source: e.source === "sample" ? ("sample" as const) : e.source === "official" ? ("official" as const) : ("user" as const),
      year: num(e.year) >= 1990 && num(e.year) <= 2100 ? Math.floor(num(e.year)) : undefined,
      examRound: num(e.examRound) > 0 ? Math.floor(num(e.examRound)) : undefined,
      examNumber: num(e.examNumber) > 0 ? Math.floor(num(e.examNumber)) : undefined,
      createdAt: str(e.createdAt),
      prompt: str(e.prompt).slice(0, 20000),
      modelAnswer: typeof e.modelAnswer === "string" ? e.modelAnswer.slice(0, 50000) : undefined,
      rubric: Array.isArray(e.rubric)
        ? e.rubric.filter(isRecord).slice(0, 100).map((r) => ({
            id: str(r.id).slice(0, 100),
            name: str(r.name).slice(0, 100),
            maxScore: clampNumber(r.maxScore, 0, 1000, 0),
            axis: r.axis === "law" ? ("law" as const) : ("ai" as const),
            keywords: Array.isArray(r.keywords)
              ? r.keywords.filter((k): k is string => typeof k === "string").slice(0, 50).map((k) => k.slice(0, 100))
              : [],
            legalBasis: typeof r.legalBasis === "string" ? r.legalBasis.slice(0, 500) : undefined,
          }))
        : [],
    })),
  ).filter((e) => e.title && e.rubric.length > 0);

  const answers = dedupeById(
    (raw.answers ?? []).filter(isRecord).map((a) => ({
      id: str(a.id).slice(0, 100),
      essayId: str(a.essayId).slice(0, 100),
      text: str(a.text).slice(0, 200000),
      createdAt: str(a.createdAt),
      seconds: typeof a.seconds === "number" && Number.isFinite(a.seconds) ? Math.floor(clampNumber(a.seconds, 0, 86400, 0)) : undefined,
      limitSeconds: typeof a.limitSeconds === "number" && Number.isFinite(a.limitSeconds) ? Math.floor(clampNumber(a.limitSeconds, 0, 86400, 0)) : undefined,
      mode: (["free", "timed", "mock"].includes(String(a.mode)) ? a.mode : undefined) as AppState["answers"][number]["mode"],
      grade: normalizeGrade(a.grade),
      // 자필 답안 확장 필드: 구버전 백업에는 없으므로 없으면 그대로 비운다.
      inputMode:
        a.inputMode === "handwritten" || a.inputMode === "typed"
          ? a.inputMode
          : undefined,
      file: normalizeFileMeta(a.file),
      pageMemos: normalizePageMemos(a.pageMemos),
      // 펜 첨삭 획(배치 65): 구버전 백업에는 없으므로 없으면 비운다.
      pageStrokes: normalizePageStrokes(a.pageStrokes),
    })),
  );

  const dateKeyOrUndef = (v: unknown) =>
    isValidDateKey(v) ? (v as string) : undefined;
  const examDates = isRecord(data.examDates)
    ? {
        first: dateKeyOrUndef(data.examDates.first),
        second: dateKeyOrUndef(data.examDates.second),
        applyStart: dateKeyOrUndef(data.examDates.applyStart),
        applyEnd: dateKeyOrUndef(data.examDates.applyEnd),
        milestones: Array.isArray(data.examDates.milestones)
          ? dedupeById(
              data.examDates.milestones.filter(isRecord).map((m) => ({
                id: str(m.id),
                label: str(m.label).slice(0, 60),
                date: dateKeyOrUndef(m.date) ?? "",
                done: m.done === true,
              })),
            ).filter((m) => m.label && m.date).slice(0, 50)
          : undefined,
        remindDays: [1, 3, 7, 14, 30].includes(Math.floor(num(data.examDates.remindDays)))
          ? Math.floor(num(data.examDates.remindDays))
          : undefined,
      }
    : undefined;

  return {
    version: 1,
    questions,
    attempts: dedupeById((raw.attempts ?? []).filter(isRecord).map((a) => ({
      id: str(a.id).slice(0, 100), questionId: str(a.questionId).slice(0, 100),
      subject: subject1(a.subject),
      selected: Math.min(4, Math.max(-1, Math.floor(num(a.selected, -1)))),
      // 답을 고르지 않은(-1) 기록이 정답으로 집계되지 않게 한다(배치 30).
      correct: a.correct === true && Math.floor(num(a.selected, -1)) >= 0, at: str(a.at),
      confidence: (["sure", "vague", "guess"].includes(String(a.confidence)) ? a.confidence : undefined) as AppState["attempts"][number]["confidence"],
      // 배치 70: 풀이 시점 출처 스냅샷 보존. 문제 삭제·팩 미적용
      // 상태에서도 관련 자격 풀이가 통계에 섞이지 않게 한다.
      source: (["sample", "user", "official", "related"].includes(String(a.source)) ? a.source : undefined) as AppState["attempts"][number]["source"],
      seconds: typeof a.seconds === "number" && Number.isFinite(a.seconds) ? Math.floor(clampNumber(a.seconds, 0, 86400, 0)) : undefined,
    }))).filter((a) => a.questionId && (isValidTimestamp(a.at))),
    wrongNotes: (() => {
      const byQuestion = new Map<string, AppState["wrongNotes"][number]>();
      for (const n of (raw.wrongNotes ?? []).filter(isRecord)) {
        if (typeof n.questionId !== "string" || !n.questionId) continue;
        const note = {
          questionId: n.questionId.slice(0, 100),
          wrongCount: Math.floor(clampNumber(n.wrongCount, 0, 100000, 0)),
          lastWrongAt: str(n.lastWrongAt), graduated: n.graduated === true,
          reason: WRONG_REASONS.includes(n.reason as WrongReason) ? (n.reason as WrongReason) : undefined,
          uncertain: n.uncertain === true,
          correctStreak: Math.floor(clampNumber(n.correctStreak, 0, 100000, 0)),
          // 배치 71 간격 복습 필드. 깨진 값은 버려 오늘 기한으로 취급한다.
          dueDate: isValidDateKey(n.dueDate) ? (n.dueDate as string) : undefined,
          intervalDays:
            typeof n.intervalDays === "number" && n.intervalDays > 0
              ? Math.floor(clampNumber(n.intervalDays, 1, 365, 1))
              : undefined,
          lastReviewedAt: typeof n.lastReviewedAt === "string" ? n.lastReviewedAt.slice(0, 40) : undefined,
        };
        const prev = byQuestion.get(note.questionId);
        // 배치 70: 중복 오답은 졸업한 최신 기록이 옛 미졸업 기록에
        // 밀려 사라지지 않게, 졸업 여부와 최근 틀린 시각을 먼저 본다.
        const better = !prev ||
          (note.graduated !== prev.graduated ? note.graduated :
            note.lastWrongAt !== prev.lastWrongAt ? note.lastWrongAt > prev.lastWrongAt :
            note.wrongCount >= prev.wrongCount);
        if (better) byQuestion.set(note.questionId, note);
      }
      return [...byQuestion.values()];
    })(),
    essays,
    answers,
    cards,
    statutes: dedupeById((raw.statutes ?? []).filter(isRecord).map((s) => ({
      id: str(s.id).slice(0, 100), lawName: str(s.lawName).slice(0, 200), article: str(s.article).slice(0, 200), body: str(s.body).slice(0, 50000),
      promulgatedAt: isValidDateKey(s.promulgatedAt) ? s.promulgatedAt : "", effectiveAt: isValidDateKey(s.effectiveAt) ? s.effectiveAt : "", revisedAt: isValidDateKey(s.revisedAt) ? s.revisedAt : "",
      sourceUrl: safeSourceUrl(s.sourceUrl), checkedAt: isValidDateKey(s.checkedAt) ? s.checkedAt : "", needsCheck: s.needsCheck === true,
    }))).filter((s) => s.lawName && s.body),
    // 시각이 깨진 사용량 기록은 오늘/이번 달 집계에서 제외되도록 버린다(배치 31).
    usage: dedupeById((raw.usage ?? []).filter(isRecord).map((u) => ({
      id: str(u.id).slice(0, 100), at: str(u.at), provider: str(u.provider).slice(0, 50),
      tokensIn: Math.floor(clampNumber(u.tokensIn, 0, 10000000, 0)), tokensOut: Math.floor(clampNumber(u.tokensOut, 0, 10000000, 0)),
    }))).filter((u) => isValidTimestamp(u.at)),
    completions,
    missionCompletions,
    // 구버전 백업 호환: 나중에 추가된 목록은 없으면 빈 배열로 채운다.
    mockExams: Array.isArray(raw.mockExams)
      ? dedupeById(raw.mockExams.filter(isRecord).map((m) => ({
          id: str(m.id).slice(0, 100), at: str(m.at),
          total: Math.floor(clampNumber(m.total, 0, 10000, 0)),
          correct: Math.min(Math.floor(clampNumber(m.total, 0, 10000, 0)), Math.floor(clampNumber(m.correct, 0, 10000, 0))),
          seconds: Math.floor(clampNumber(m.seconds, 0, 86400, 0)),
          ...(typeof m.year === "number" && m.year >= 2000 && m.year <= 2100
            ? {
                year: Math.floor(m.year),
                questionIds: Array.isArray(m.questionIds)
                  ? [...new Set(m.questionIds.filter((v): v is string => typeof v === "string").map((v) => v.slice(0, 100)))].slice(0, 300)
                  : [],
                excludedMissing: Math.floor(clampNumber(m.excludedMissing, 0, 1000, 0)),
              }
            : {}),
          bySubject: Array.isArray(m.bySubject)
            ? (() => {
                // 과목 중복은 합치고 정답 수는 문항 수를 넘지 않게 자른다(배치 30).
                const by = new Map<string, { subject: Subject1; total: number; correct: number }>();
                for (const b of m.bySubject.filter(isRecord)) {
                  const subject = subject1(b.subject);
                  const total = Math.floor(clampNumber(b.total, 0, 10000, 0));
                  const correct = Math.min(total, Math.floor(clampNumber(b.correct, 0, 10000, 0)));
                  const prev = by.get(subject);
                  if (prev) { prev.total += total; prev.correct += correct; }
                  else by.set(subject, { subject, total, correct });
                }
                return [...by.values()];
              })()
            : [],
        }))).filter((m) => isValidTimestamp(m.at))
      : [],
    essayMocks: Array.isArray(raw.essayMocks)
      ? dedupeById(raw.essayMocks.filter(isRecord).map((m) => ({
          id: str(m.id).slice(0, 100), at: str(m.at),
          essayIds: Array.isArray(m.essayIds)
            ? [...new Set(m.essayIds.filter((v): v is string => typeof v === "string").map((v) => v.slice(0, 100)))].slice(0, 20)
            : [],
          seconds: Math.floor(clampNumber(m.seconds, 0, 86400, 0)),
          limitSeconds: Math.floor(clampNumber(m.limitSeconds, 0, 86400, 0)),
          maxScore: clampNumber(m.maxScore, 0, 10000, 0),
          totalScore: Math.min(clampNumber(m.maxScore, 0, 10000, 0), clampNumber(m.totalScore, 0, 10000, 0)),
          ...(typeof m.year === "number" && m.year >= 2000 && m.year <= 2100
            ? { year: Math.floor(m.year), subject: subject2(m.subject) }
            : {}),
        }))).filter((m) => isValidTimestamp(m.at))
      : [],
    calcAttempts: Array.isArray(raw.calcAttempts)
      ? dedupeById(raw.calcAttempts.filter(isRecord).map((c) => ({
          id: str(c.id).slice(0, 100), at: str(c.at), kind: str(c.kind).slice(0, 50),
          totalSteps: Math.floor(clampNumber(c.totalSteps, 0, 1000, 0)),
          correctSteps: Math.min(Math.floor(clampNumber(c.totalSteps, 0, 1000, 0)), Math.floor(clampNumber(c.correctSteps, 0, 1000, 0))),
          firstWrongStep: Math.floor(clampNumber(c.firstWrongStep, -1, 1000, -1)),
        }))).filter((c) => isValidTimestamp(c.at))
      : [],
    clozeAttempts: Array.isArray(raw.clozeAttempts)
      ? dedupeById(raw.clozeAttempts.filter(isRecord).map((c) => ({
          id: str(c.id).slice(0, 100), at: str(c.at), statuteId: str(c.statuteId).slice(0, 100),
          total: Math.floor(clampNumber(c.total, 0, 10000, 0)),
          correct: Math.min(Math.floor(clampNumber(c.total, 0, 10000, 0)), Math.floor(clampNumber(c.correct, 0, 10000, 0))),
        }))).filter((c) => isValidTimestamp(c.at))
      : [],
    examDates,
    // 배치 82: 없는 필드를 기본값으로 채우지 않는다. 기본값 주입이
    // 동기화 다운로드의 빈 설정 가드를 무력화해 서버 설정을 덮었다.
    studyGoals: isRecord(data.studyGoals)
      ? {
          ...(typeof data.studyGoals.weeklyFirst === "number" && Number.isFinite(data.studyGoals.weeklyFirst)
            ? { weeklyFirst: Math.floor(clampNumber(data.studyGoals.weeklyFirst, 1, 10000, 70)) } : {}),
          ...(typeof data.studyGoals.weeklySecond === "number" && Number.isFinite(data.studyGoals.weeklySecond)
            ? { weeklySecond: Math.floor(clampNumber(data.studyGoals.weeklySecond, 1, 1000, 7)) } : {}),
          ...(typeof data.studyGoals.dailyMinutes === "number" && Number.isFinite(data.studyGoals.dailyMinutes)
            ? { dailyMinutes: Math.floor(clampNumber(data.studyGoals.dailyMinutes, 0, 1440, 60)) } : {}),
        }
      : undefined,
    queueOrder: Array.isArray(data.queueOrder) ? [...new Set(data.queueOrder.filter((v): v is string => typeof v === "string"))].slice(0, 50) : undefined,
    studyLogs: Array.isArray(data.studyLogs)
      ? dedupeById(data.studyLogs.filter(isRecord).map((l) => ({
          id: str(l.id), date: isValidDateKey(l.date) ? (l.date as string) : "",
          subject: str(l.subject).slice(0, 50) || "기타",
          minutes: Math.min(1440, Math.max(0, Math.floor(num(l.minutes)))),
          memo: typeof l.memo === "string" ? l.memo.slice(0, 200) : undefined,
        }))).filter((l) => l.date && l.minutes > 0)
      : [],
    lastBackupAt: typeof data.lastBackupAt === "string" && isValidTimestamp(data.lastBackupAt) ? data.lastBackupAt : undefined,
    lastSyncAt: typeof data.lastSyncAt === "string" && isValidTimestamp(data.lastSyncAt) ? data.lastSyncAt : undefined,
    plan: isRecord(data.plan)
      ? { targetYear: num(data.plan.targetYear) >= 2026 && num(data.plan.targetYear) <= 2100 ? Math.floor(num(data.plan.targetYear)) : undefined,
          restDays: typeof data.plan.restDays === "string" ? data.plan.restDays.slice(0, 100) : undefined }
      : undefined,
    quickNotes: normalizeQuickNotes(data.quickNotes),
    packFingerprints: isRecord(data.packFingerprints)
      ? Object.fromEntries(
          Object.entries(data.packFingerprints)
            .filter((entry): entry is [string, string] =>
              entry[0].length <= 100 && typeof entry[1] === "string" && entry[1].length <= 60)
            // 배치 63: 지문 실측 4,085개. 2,000 상한이 팩 갱신을 조용히 막았다.
            .slice(0, 20000)
            // 배치 79: 레거시 카드 ID 지문 키를 안정 ID로 함께 옮긴다.
            .map(([id, fp]) => [cardIdRemap.get(id) ?? id, fp] as [string, string]),
        )
      : undefined,
    // 배치 79: 삭제한 팩 항목 툼스톤. 팩 항목 id 모양만 남긴다.
    // 배치 80(P1): 판정은 batch48.isPackItemId 단일 정의를 쓴다.
    // public-만 남기면 공식 기출·관련 자격 툼스톤이 정규화에서
    // 사라져 삭제한 문항이 재적용 때 되살아났다.
    packTombstones: Array.isArray(data.packTombstones)
      ? [...new Set(
          data.packTombstones.filter(
            (v): v is string =>
              typeof v === "string" && isPackItemId(v) && v.length <= 100,
          ),
        )].slice(-MAX_PACK_TOMBSTONES)
      : undefined,
    planChecks: normalizePlanChecks(data.planChecks),
    englishScore: isRecord(data.englishScore)
      ? {
          test: str(data.englishScore.test).slice(0, 50) || undefined,
          score: num(data.englishScore.score) > 0 ? clampNumber(data.englishScore.score, 0, 10000, 0) : undefined,
          target: num(data.englishScore.target) > 0 ? clampNumber(data.englishScore.target, 0, 10000, 0) : undefined,
          expiresAt: isValidDateKey(data.englishScore.expiresAt)
            ? (data.englishScore.expiresAt as string)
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
    // 카드 임의 필드도 내보내지 않는다(배치 30 허용 필드만).
    cards: state.cards.map((c) => ({
      id: c.id, front: c.front, back: c.back, kind: c.kind,
      intervalDays: c.intervalDays, dueDate: c.dueDate, reviews: c.reviews,
      suspended: c.suspended,
      lastRating: c.lastRating, createdAt: c.createdAt, fsrs: c.fsrs,
    })),
    answers: state.answers.map((a) =>
      stripFileBody({
        ...a,
        file: normalizeFileMeta(a.file),
        pageMemos: normalizePageMemos(a.pageMemos),
        pageStrokes: normalizePageStrokes(a.pageStrokes),
      }),
    ),
  };
  return JSON.stringify(safe, null, 2);
}

/** 카드 목록을 Anki 등에서 가져올 수 있는 TSV(앞면/뒷면/종류)로 만든다. */
export function cardsToTsv(cards: AppState["cards"]): string {
  // 배치 74: TSV도 스프레드시트 수식 주입을 막는다(CSV와 같은 규칙).
  const clean = (v: string) => {
    const flat = v.replace(/[\t\r\n]+/g, " ").trim();
    return /^[=+\-@]/.test(flat) ? `'${flat}` : flat;
  };
  return cards.map((c) => `${clean(c.front)}\t${clean(c.back)}\t${clean(c.kind)}`).join("\n");
}
