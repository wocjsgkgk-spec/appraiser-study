import {
  contentFingerprint,
  essayPackContent,
  questionPackContent,
} from "./batch48.ts";
import { mergePackFingerprints } from "./batch65.ts";
import { mergeTombstones } from "./batch81.ts";
import { MAX_PACK_TOMBSTONES } from "./batch48.ts";
import type {
  AppState,
  Card,
  EssayQuestion,
  Question,
  Statute,
  WrongNote,
} from "./types.ts";

/**
 * 배치 63: 감사 P1 수정 + 벤더링(lucide-react) + 데이터 확장.
 *
 * 감사(2026-12-28, 1440/1280/390/360px × 9탭 로컬 측정) 핵심:
 * - 팩 적용 후 상태 JSON 6.76MB > 동기화 상한 4MB라 동기화가 항상 실패.
 * - 팩 지문 4,085개가 저장 정규화에서 2,000개로 잘려 팩 갱신이 멈춤.
 * - 검색에서 관련 자격 기출을 누르면 전체 풀 인덱스가 어긋나 엉뚱한 문제 표시.
 * - 검색이 입력마다 전체 색인+Fuse를 재구축(289~890ms/회 하한 측정).
 */

// 배치 70: 지문 정의는 batch48.questionPackContent/essayPackContent
// 단일 정의를 쓴다(difficulty 포함 전 필드, bookmarked 제외).

/** 사용자가 직접 고친 팩 항목인지(지문과 현재 내용이 다름). */
function isEditedPackItem(
  id: string,
  currentFingerprint: string,
  fingerprints: Record<string, string> | undefined,
): boolean {
  const stored = fingerprints?.[id];
  // 배치 68: 지문이 없으면(구버전 백업 등) 수정 여부를 알 수 없으므로
  // 안전하게 본문째 포함한다. 팩 병합 판정과 방향을 맞춘다.
  if (!stored) return true;
  return stored !== currentFingerprint;
}

/**
 * 동기화 업로드용 상태: 기기마다 팩으로 다시 받을 수 있는 공식·관련
 * 기출 본문(고치지 않은 항목)을 빼서 4MB 상한 안에 들어가게 한다.
 * 북마크했거나 직접 고친 기출은 본문째 올린다. 풀이·오답·답안·카드
 * 진행·조문·지문 등 사용자 기록은 전부 유지한다.
 */
export function toSyncState(state: AppState): AppState {
  const fingerprints = state.packFingerprints;
  const questions = state.questions.filter((q) => {
    if (q.source !== "official" && q.source !== "related") return true;
    if (q.bookmarked) return true;
    return isEditedPackItem(q.id, contentFingerprint(questionPackContent(q)), fingerprints);
  });
  const essays = state.essays.filter((e) => {
    if (e.source !== "official") return true;
    return isEditedPackItem(e.id, contentFingerprint(essayPackContent(e)), fingerprints);
  });
  return { ...state, questions, essays };
}

/**
 * 동기화 다운로드 병합: 서버 상태(사용자 기록)를 기준으로 하되,
 * 업로드 때 빠진 기출 본문은 이 기기의 팩 항목으로 채운다.
 * 이 기기에만 있는 팩 항목은 뒤에 붙는다. 서버가 구버전 전체
 * 상태여도 그대로 동작한다.
 *
 * 배치 66: 확인 창 대기 중 이 기기에서 생긴 비팩 기록(풀이·답안·
 * 카드 진행 등)이 적용 결과에서 빠지고 스냅샷에만 남던 사각지대를
 * 고쳤다. 비팩 기록은 id 합집합으로 살린다. 날짜별 완료 기록도
 * 합집합이다.
 *
 * 배치 70(P0) 충돌 정책 — 모드가 둘이다.
 * - 다운로드(propagateDeletions:false): base는 확인 시점 로컬일 뿐
 *   서버와의 공통 조상이 아니므로, 확인 전에 이미 있던 미업로드
 *   로컬 편집(카드 앞면·오답 졸업·빠른메모·답안 조정점수·시험
 *   마일스톤 등)이 서버 옛본과 같은 id로 충돌하면 로컬을 보존한다.
 *   공통 조상이 없어 어느 쪽 편집이 최신인지 알 수 없으므로, 다른
 *   기기에서만 있는 서버본은 여전히 서버에 남아 있지만 로컬 편집은
 *   덮으면 복구할 곳이 없다는 쪽을 택한다. 단, 진행 수치(카드
 *   복습·오답 횟수 등)는 더 나간 쪽을 필드 단위로 합치고, 팩
 *   항목(문제·논술)은 로컬이 고치지 않은 팩 복사본이면 서버본을
 *   받아 다운로드 목적을 해치지 않는다.
 * - 다중 탭 재로딩(propagateDeletions:true, 기본값): base가 공통
 *   조상 근사이므로 기존 3방향 병합(배치 67·68)을 그대로 유지한다.
 */
const sameJson = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * 배치 67: 확인 창을 여는 시점 상태(base)를 알면 3방향으로 병합한다.
 * 확인 대기 중 이 기기에서 같은 id 기록을 고쳤고(local≠base) 서버본이
 * 그 편집을 담고 있지 않으면(remote가 base와 같거나 없음) 로컬 편집을
 * 살린다. 양쪽 다 고쳤으면 기존 규칙(preferLocal, 없으면 서버 우선)을 쓴다.
 */
function unionById<T extends { id: string }>(
  remote: T[] | undefined,
  local: T[] | undefined,
  preferLocal?: (localItem: T, remoteItem: T) => boolean,
  base?: T[] | undefined,
  propagateDeletions = true,
  // 다운로드 모드 같은 id 충돌의 필드 병합(카드 진행·팩 항목 등).
  // 없으면 로컬 항목 전체를 보존한다.
  mergeConflict?: (localItem: T, remoteItem: T) => T,
): T[] {
  const baseById = new Map((base ?? []).map((i) => [i.id, i]));
  // 배치 68: 삭제 전파. base에 있던 항목이 한쪽에서 사라졌고 다른 쪽이
  // base와 같으면 삭제된 것으로 보고 되살리지 않는다. 양쪽 다 고쳤거나
  // 한쪽만 고친 채 다른 쪽에서 지웠으면 편집을 살린다.
  const deleted = new Set<string>();
  if (base !== undefined && propagateDeletions) {
    const remoteById = new Map((remote ?? []).map((i) => [i.id, i]));
    const localById = new Map((local ?? []).map((i) => [i.id, i]));
    for (const b of base) {
      const r = remoteById.get(b.id);
      const l = localById.get(b.id);
      if (!r && l && sameJson(l, b)) deleted.add(b.id);
      if (!l && r && sameJson(r, b)) deleted.add(b.id);
      if (!r && !l) deleted.add(b.id);
    }
  }
  const byId = new Map<string, T>();
  for (const item of remote ?? []) byId.set(item.id, item);
  for (const item of local ?? []) {
    const existing = byId.get(item.id);
    if (!existing) { byId.set(item.id, item); continue; }
    if (sameJson(item, existing)) continue;
    if (!propagateDeletions) {
      // 배치 70 다운로드 모드: 미업로드 로컬 편집을 서버 옛본으로
      // 덮지 않는다. 필드 병합이 정의된 종류만 그 규칙을 따른다.
      byId.set(item.id, mergeConflict ? mergeConflict(item, existing) : item);
      continue;
    }
    const baseItem = baseById.get(item.id);
    const localEditedDuringWait = base !== undefined && !sameJson(item, baseItem);
    const remoteHasEdit = base !== undefined && !sameJson(existing, baseItem);
    if (localEditedDuringWait && !remoteHasEdit) byId.set(item.id, item);
    else if (preferLocal?.(item, existing)) byId.set(item.id, item);
  }
  // 서버 순서를 유지하고 이 기기에만 있는 기록은 뒤에 붙인다.
  // 중복 id는 첫 항목만 남긴다(정규화를 거치지 않은 입력 방어).
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of [...(remote ?? []), ...(local ?? [])]) {
    if (seen.has(item.id) || deleted.has(item.id)) continue;
    seen.add(item.id);
    out.push(byId.get(item.id)!);
  }
  return out;
}

function unionDateLists(
  remote: Record<string, string[]> | undefined,
  local: Record<string, string[]> | undefined,
  base?: Record<string, string[]> | undefined,
  propagateDeletions = true,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [date, ids] of Object.entries(remote ?? {})) out[date] = [...ids];
  for (const [date, ids] of Object.entries(local ?? {})) {
    out[date] = [...new Set([...(out[date] ?? []), ...ids])];
  }
  // 배치 68: base에 있던 체크를 한쪽에서 해제했으면 되살리지 않는다.
  if (base !== undefined && propagateDeletions) {
    for (const [date, ids] of Object.entries(base)) {
      const inRemote = new Set(remote?.[date] ?? []);
      const inLocal = new Set(local?.[date] ?? []);
      const removed = ids.filter((id) => !inRemote.has(id) || !inLocal.has(id));
      if (removed.length && out[date]) {
        out[date] = out[date].filter((id) => !removed.includes(id));
        if (!out[date].length) delete out[date];
      }
    }
  }
  return out;
}

/**
 * 오답 진행 비교(배치 70 보강): wrongCount·lastWrongAt만이 아니라
 * 졸업·연속 정답까지 본다. 양수면 로컬 진행이 더 나간 것이다.
 */
function compareWrongProgress(local: WrongNote, remote: WrongNote): number {
  if (local.wrongCount !== remote.wrongCount) {
    return local.wrongCount - remote.wrongCount;
  }
  if (local.lastWrongAt !== remote.lastWrongAt) {
    return local.lastWrongAt > remote.lastWrongAt ? 1 : -1;
  }
  const streak = (local.correctStreak ?? 0) - (remote.correctStreak ?? 0);
  if (streak !== 0) return streak;
  return Number(local.graduated) - Number(remote.graduated);
}

/**
 * 다운로드 모드 오답 병합: 횟수·시각·연속 정답은 더 나간 쪽을
 * 남기고(어느 쪽 기록도 버리지 않음), 졸업 여부·이유·애매 표시는
 * 로컬 편집을 보존한다. 단, 오답 활동(wrongCount·lastWrongAt)이
 * 서버본이 더 나갔으면 졸업 여부는 서버본을 따른다(졸업 뒤 다른
 * 기기에서 다시 틀린 경우를 되살리지 않기 위해). 활동이 같으면
 * 어느 한쪽 졸업이라도 있으면 졸업을 유지한다.
 */
function mergeWrongDownload(local: WrongNote, remote: WrongNote): WrongNote {
  const activity =
    local.wrongCount !== remote.wrongCount
      ? local.wrongCount - remote.wrongCount
      : local.lastWrongAt === remote.lastWrongAt
        ? 0
        : local.lastWrongAt > remote.lastWrongAt
          ? 1
          : -1;
  const streak =
    local.correctStreak === undefined && remote.correctStreak === undefined
      ? undefined
      : Math.max(local.correctStreak ?? 0, remote.correctStreak ?? 0);
  return {
    questionId: local.questionId,
    wrongCount: Math.max(local.wrongCount, remote.wrongCount),
    lastWrongAt:
      local.lastWrongAt > remote.lastWrongAt
        ? local.lastWrongAt
        : remote.lastWrongAt,
    graduated:
      activity > 0
        ? local.graduated
        : activity < 0
          ? remote.graduated
          : local.graduated || remote.graduated,
    reason: local.reason ?? remote.reason,
    // 배치 71: 애매 표시는 OR 병합(false가 상대 true를 버리지 않게).
    uncertain: Boolean(local.uncertain || remote.uncertain),
    // 간격 복습: 기한이 이른 쪽(더 급한 복습)을 남긴다.
    dueDate:
      local.dueDate && remote.dueDate
        ? (local.dueDate < remote.dueDate ? local.dueDate : remote.dueDate)
        : (local.dueDate ?? remote.dueDate),
    intervalDays: Math.min(local.intervalDays ?? 999, remote.intervalDays ?? 999) === 999
      ? undefined
      : Math.min(local.intervalDays ?? 999, remote.intervalDays ?? 999),
    lastReviewedAt:
      (local.lastReviewedAt ?? "") > (remote.lastReviewedAt ?? "")
        ? local.lastReviewedAt
        : remote.lastReviewedAt,
    correctStreak: streak,
  };
}

/**
 * 다운로드 모드 카드 병합: 내용(앞면·뒷면·종류)은 로컬 편집을
 * 보존하고, 복습 진행은 reviews가 더 많은 쪽을 남긴다.
 */
function mergeCardDownload(local: Card, remote: Card): Card {
  // 배치 71: 유예는 어느 쪽에든 있으면 유지한다(상대 기기 복습이
  // 더 많다는 이유로 조용히 풀리지 않게).
  const suspended =
    local.suspended || remote.suspended ||
    local.dueDate >= "9999-12-31" || remote.dueDate >= "9999-12-31"
      ? true
      : undefined;
  if (local.reviews >= remote.reviews) return { ...local, suspended };
  return {
    ...remote,
    front: local.front,
    back: local.back,
    kind: local.kind,
    createdAt: local.createdAt,
    suspended,
  };
}

export function mergeSyncDownload(
  local: AppState,
  remote: AppState,
  base?: AppState,
  opts?: { propagateDeletions?: boolean },
): AppState {
  // 배치 69(P0): 동기화 다운로드의 base는 확인 시점 로컬 상태일 뿐
  // 서버와의 공통 조상이 아니다. 삭제 전파를 켜면 아직 업로드하지
  // 않은 로컬 기록이 "서버에서 지워진 것"으로 오판돼 사라진다.
  // 다운로드는 propagateDeletions:false로 합집합만 적용하고, 다중 탭
  // 재로딩처럼 base가 공통 조상 근사인 경우에만 전파를 유지한다.
  const propagate = opts?.propagateDeletions ?? true;
  // 팩 항목은 로컬이 직접 고쳤을 때만 로컬을 보존한다. 고치지 않은
  // 팩 복사본이면 서버본(다른 기기의 수정·북마크·새 팩)을 받는다.
  // 북마크는 사용자 상태라 어느 쪽에든 있으면 유지한다.
  const mergeQuestionDownload = (l: Question, r: Question): Question => {
    const localEdited = isEditedPackItem(
      l.id,
      contentFingerprint(questionPackContent(l)),
      local.packFingerprints,
    );
    const winner = localEdited ? l : r;
    return { ...winner, bookmarked: Boolean(l.bookmarked || r.bookmarked) };
  };
  const questions = unionById(
    remote.questions, local.questions, undefined, base?.questions, propagate,
    mergeQuestionDownload,
  );
  const essays = unionById(
    remote.essays, local.essays, undefined, base?.essays, propagate,
    (l, r) =>
      isEditedPackItem(l.id, contentFingerprint(essayPackContent(l)), local.packFingerprints)
        ? l
        : r,
  );
  const baseWrong = new Map((base?.wrongNotes ?? []).map((n) => [n.questionId, n]));
  const wrongByQuestion = new Map(
    remote.wrongNotes.map((n) => [n.questionId, n]),
  );
  for (const note of local.wrongNotes) {
    const existing = wrongByQuestion.get(note.questionId);
    if (!existing) {
      wrongByQuestion.set(note.questionId, note);
      continue;
    }
    if (sameJson(note, existing)) continue;
    if (!propagate) {
      // 배치 70 다운로드 모드: 졸업·이유 등 로컬 편집을 필드 병합으로
      // 보존하고 횟수·연속 정답은 더 나간 쪽을 남긴다.
      wrongByQuestion.set(note.questionId, mergeWrongDownload(note, existing));
      continue;
    }
    // 배치 67: 확인 대기 중 졸업·수정했고 서버본이 그 전 상태면 로컬을 살린다.
    const editedDuringWait =
      base !== undefined && !sameJson(note, baseWrong.get(note.questionId));
    const remoteHasEdit =
      base !== undefined && !sameJson(existing, baseWrong.get(note.questionId));
    // 배치 68: base에 있던 오답을 대기 중 졸업(삭제)했고 서버본이
    // 그대로면 되살리지 않는다. 아래 루프 뒤에서 제거한다.
    // 배치 70: 진행 비교에 졸업·연속 정답까지 포함한다.
    if (
      (editedDuringWait && !remoteHasEdit) ||
      compareWrongProgress(note, existing) > 0
    ) {
      wrongByQuestion.set(note.questionId, note);
    }
  }
  if (base !== undefined && propagate) {
    const localWrongIds = new Set(local.wrongNotes.map((n) => n.questionId));
    const remoteWrongById = new Map(remote.wrongNotes.map((n) => [n.questionId, n]));
    for (const b of base.wrongNotes) {
      const r = remoteWrongById.get(b.questionId);
      if (!localWrongIds.has(b.questionId) && r && sameJson(r, b)) {
        wrongByQuestion.delete(b.questionId);
      }
      if (!r && localWrongIds.has(b.questionId)) {
        const l = local.wrongNotes.find((n) => n.questionId === b.questionId);
        if (l && sameJson(l, b)) wrongByQuestion.delete(b.questionId);
      }
    }
  }
  // 배치 67: 시험 일정·목표·계획·영어 성적·큐 순서 같은 단일 설정도
  // 확인 대기 중 이 기기에서 바꿨으면 그 값을 살린다.
  // 배치 70: 다운로드 모드에서는 확인 전 미업로드 설정 변경(시험
  // 마일스톤 등)도 서버 옛본에 덮이지 않게, 로컬 값이 비어 있지
  // 않고 서버와 다르면 로컬을 보존한다. 로컬이 비어 있으면(새 기기
  // 등) 편집이 아니므로 서버 설정을 받는다. 다중 탭 모드는 기존
  // 3방향 규칙을 유지한다.
  const isEmptySetting = (v: unknown): boolean =>
    v === undefined || v === null ||
    (Array.isArray(v) && v.length === 0) ||
    // 배치 71: 정규화가 만든 "키만 있고 전부 undefined"인 설정 객체도
    // 빈 것으로 본다. 안 그러면 새 기기에서도 로컬 빈 설정이 이겨
    // 서버 설정이 영원히 내려오지 않는다.
    (typeof v === "object" &&
      Object.values(v as object).every(
        (x) => x === undefined || x === null || (Array.isArray(x) && x.length === 0),
      ));
  const setting = <K extends keyof AppState>(key: K): AppState[K] =>
    (!propagate &&
      !isEmptySetting(local[key]) &&
      !sameJson(local[key], remote[key])) ||
    (base !== undefined && !sameJson(local[key], base[key]) && sameJson(remote[key], base[key])) ||
    // 배치 69: 서버 설정이 비어 있는데 이 기기에 값이 있으면 지우지 않는다.
    (isEmptySetting(remote[key]) && !isEmptySetting(local[key]))
      ? local[key]
      : remote[key];
  const laterIso = (a?: string, b?: string): string | undefined =>
    !a ? b : !b ? a : a > b ? a : b;
  // 배치 79: 삭제한 팩 항목 툼스톤은 합집합으로 전파하고, 병합
  // 결과에서 해당 팩 항목을 제거한다. 한 기기에서 지운 팩 카드가
  // 다른 기기 복사본 때문에 되살아나지 않는다.
  // 배치 81: 합집합이 상한을 넘으면 양쪽 최신 끝에서 번갈아
  // 취해 한쪽 기기의 삭제만 통째로 잘리지 않게 한다.
  const packTombstones = mergeTombstones(
    remote.packTombstones,
    local.packTombstones,
    MAX_PACK_TOMBSTONES,
  );
  const tombstoneSet = new Set(packTombstones);
  const dropTombstoned = <T extends { id: string }>(items: T[]): T[] =>
    tombstoneSet.size === 0 ? items : items.filter((i) => !tombstoneSet.has(i.id));
  return {
    ...remote,
    examDates: setting("examDates"),
    // 배치 82: studyGoals는 필드 단위로 병합한다. 한 필드만 바꾼
    // 기기가 나머지 필드의 서버 값을 기본값으로 덮지 않게 한다.
    studyGoals: (() => {
      const merged = { ...remote.studyGoals };
      for (const k of ["weeklyFirst", "weeklySecond", "dailyMinutes"] as const) {
        const lv = local.studyGoals?.[k];
        const rv = remote.studyGoals?.[k];
        const bv = base?.studyGoals?.[k];
        if (lv !== undefined && (!propagate && lv !== rv || (base !== undefined && lv !== bv && rv === bv) || rv === undefined)) {
          merged[k] = lv;
        }
      }
      return Object.keys(merged).length > 0 ? merged : undefined;
    })(),
    plan: setting("plan"),
    englishScore: setting("englishScore"),
    queueOrder: setting("queueOrder"),
    lastBackupAt: laterIso(local.lastBackupAt, remote.lastBackupAt),
    questions: dropTombstoned(questions),
    essays: dropTombstoned(essays),
    attempts: unionById(remote.attempts, local.attempts, undefined, base?.attempts, propagate),
    wrongNotes: [...wrongByQuestion.values()],
    answers: unionById(remote.answers, local.answers, undefined, base?.answers, propagate),
    cards: dropTombstoned(unionById(
      remote.cards, local.cards, (l, r) => l.reviews > r.reviews,
      base?.cards, propagate, mergeCardDownload,
    )),
    // 조문은 확인일이 더 새것인 쪽을 받고, 같으면 로컬 편집을 보존한다.
    statutes: dropTombstoned(unionById(
      remote.statutes, local.statutes, undefined, base?.statutes, propagate,
      (l: Statute, r: Statute) => (r.checkedAt > l.checkedAt ? r : l),
    )),
    usage: unionById(remote.usage, local.usage, undefined, base?.usage, propagate),
    completions: unionDateLists(remote.completions, local.completions, base?.completions, propagate),
    missionCompletions: unionDateLists(
      remote.missionCompletions,
      local.missionCompletions,
      base?.missionCompletions,
      propagate,
    ),
    mockExams: unionById(remote.mockExams, local.mockExams, undefined, base?.mockExams, propagate),
    essayMocks: unionById(remote.essayMocks, local.essayMocks, undefined, base?.essayMocks, propagate),
    calcAttempts: unionById(remote.calcAttempts, local.calcAttempts, undefined, base?.calcAttempts, propagate),
    clozeAttempts: unionById(remote.clozeAttempts, local.clozeAttempts, undefined, base?.clozeAttempts, propagate),
    studyLogs: unionById(remote.studyLogs, local.studyLogs, undefined, base?.studyLogs, propagate),
    quickNotes: unionById(remote.quickNotes, local.quickNotes, undefined, base?.quickNotes, propagate),
    planChecks: unionDateLists(remote.planChecks, local.planChecks, base?.planChecks, propagate),
    // 배치 65: 지문은 이 기기(로컬) 우선. 옛 원격 지문이 로컬 최신
    // 지문을 덮으면 팩 갱신 판정이 어긋난다(batch65.mergePackFingerprints).
    packFingerprints: mergePackFingerprints(
      local.packFingerprints,
      remote.packFingerprints,
    ),
    packTombstones: packTombstones.length > 0 ? packTombstones : undefined,
  };
}

/** 동기화 페이로드가 상한 안에 드는지 바이트로 잰다. */
export function syncPayloadBytes(state: AppState): number {
  return new TextEncoder().encode(JSON.stringify(toSyncState(state))).length;
}

/**
 * 검색 결과 이동: 대상 문제가 속한 풀(관련 자격/전체)과 그 풀 안
 * 인덱스를 돌려준다. 전체 풀은 관련 기출을 제외하므로(배치 59)
 * 전체 배열 인덱스를 그대로 쓰면 엉뚱한 문제가 열린다(감사 P1-3).
 */
export function searchTargetPool(
  questions: Question[],
  targetId: string,
): { mode: "all" | "related"; index: number } | null {
  const target = questions.find((q) => q.id === targetId);
  if (!target) return null;
  if (target.source === "related") {
    const pool = questions.filter((q) => q.source === "related");
    return { mode: "related", index: pool.findIndex((q) => q.id === targetId) };
  }
  const pool = questions.filter((q) => q.source !== "related");
  return { mode: "all", index: pool.findIndex((q) => q.id === targetId) };
}

/**
 * 단원 필터 옵션은 지금 모드의 풀에서만 만든다(감사 P2-6).
 * 전체/과목 모드에서 관련 자격 단원을 고르면 0문항이 되던 혼합을 막는다.
 */
export function unitOptionsForPool(pool: Question[]): string[] {
  return [...new Set(pool.map((q) => q.unit?.trim()).filter(Boolean) as string[])].sort(
    (a, b) => a.localeCompare(b, "ko"),
  );
}

/** 해설 메모 필터는 공식 기출 기준이라 관련 자격 모드에서는 적용하지 않는다. */
export function explanationFilterApplies(mode: string): boolean {
  return mode !== "related";
}

/** 개수 표기 기준 통일: 감정평가사 문제(공식+연습+사용자)와 관련 자격을 나눠 센다. */
export function questionCounts(questions: Question[]): { core: number; related: number } {
  const related = questions.filter((q) => q.source === "related").length;
  return { core: questions.length - related, related };
}

/** 배치 63 데이터: 과목별 카드 각 4장·연습 각 4개·논술 3개 직접 작성.
 * 학원 해설·모범답안 미복제. 2026-12-28 확인·작성. */
export const batch63CardRows: [string, string, string][] = [
  ["[민법] 표현대리의 종류와 효과는? (민법 제125·126·129조)", "대리권 수여 표시, 권한을 넘은 표현대리, 대리권 소멸 후 표현대리가 있다. 상대방이 선의·무과실이면 본인이 책임진다. (민법 제125·126·129조) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "민법"],
  ["[민법] 부당이득 반환의 범위는? (민법 제748조)", "선의 수익자는 받은 이익이 현존하는 한도에서, 악의 수익자는 받은 이익에 이자를 붙여 반환하고 손해가 있으면 배상한다. (민법 제748조) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "민법"],
  ["[민법] 공동저당과 대위란? (민법 제368조)", "같은 채권의 담보로 여러 부동산에 저당권을 설정한 경우, 경매 대가를 각 부동산 가액 비율로 나눠 부담한다. (민법 제368조) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "민법"],
  ["[민법] 유류분의 비율은? (민법 제1112조)", "직계비속과 배우자는 법정상속분의 1/2, 직계존속과 형제자매는 1/3이다. (민법 제1112조) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "민법"],
  ["[경제] 한계효용 체감과 수요곡선의 관계는?", "소비량이 늘수록 한계효용이 줄어들어, 지불 의사가 낮아지므로 수요곡선은 우하향한다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "경제학원론"],
  ["[경제] 독점의 가격 설정 조건은?", "한계수입과 한계비용이 같은 생산량에서 수요곡선이 허용하는 가격을 받는다. 가격은 한계비용보다 높다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "경제학원론"],
  ["[경제] 총수요-총공급에서 스태그플레이션은?", "비용 상승으로 총공급이 줄어 물가 상승과 산출 감소가 함께 나타나는 현상이다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "경제학원론"],
  ["[경제] 환율 상승(원화 약세)이 수출입에 미치는 영향은?", "수출품의 외화 표시 가격이 싸져 수출이 늘기 쉽고, 수입품의 원화 가격이 비싸져 수입이 줄기 쉽다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "경제학원론"],
  ["[부동산] 부동산 가격의 이중성은?", "부동산 가격은 교환의 대가인 가격과 용익의 대가인 임료로 나뉘어 형성된다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "부동산학원론"],
  ["[부동산] 수익방식의 두 방법은?", "한 기간 순수익을 환원하는 직접환원법과, 여러 기간 현금흐름을 할인하는 할인현금흐름분석법(DCF법)이다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "부동산학원론"],
  ["[부동산] 토지 잔여법이란?", "복합부동산 전체 수익에서 건물 귀속분을 빼고 남은 토지 수익을 환원해 토지가격을 구하는 방법이다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "부동산학원론"],
  ["[부동산] 부동산 시장 실패의 원인은?", "정보 비대칭, 외부효과, 공공재 성격, 독과점 등이 시장 가격 기능을 왜곡한다. (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "부동산학원론"],
  ["[관계법규] 감정평가 의뢰와 수수료의 근거는?", "감정평가법은 감정평가업자의 업무 범위와 수수료 기준을 정하고, 의뢰인은 정해진 기준에 따라 수수료를 낸다. (감정평가법) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "감정평가관계법규"],
  ["[관계법규] 표준주택가격과 개별주택가격의 차이는?", "표준주택가격은 국토교통부장관이, 개별주택가격은 시장·군수·구청장이 표준주택을 기준으로 산정해 공시한다. (부동산공시법) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "감정평가관계법규"],
  ["[관계법규] 잔여지 보상 청구의 요건은?", "사업으로 토지 일부가 취득·사용돼 잔여지 가격이 떨어지거나 종래 목적 사용이 곤란하면 손실을 보상받을 수 있다. (토지보상법) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "감정평가관계법규"],
  ["[관계법규] 지구단위계획의 목적은?", "도시·군계획구역 일부를 체계적·계획적으로 개발·관리하기 위해 토지이용과 건축물 등을 정하는 계획이다. (국토계획법) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "감정평가관계법규"],
  ["[회계] 매출채권 대손충당금 설정 방식은?", "기대신용손실을 추정해 손실충당금을 인식한다. 간편법으로 전체 기간 기대신용손실을 쓸 수 있다. (K-IFRS 제1109호) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "회계학"],
  ["[회계] 리스제공자의 금융리스·운용리스 분류 기준은?", "기초자산 소유에 따른 위험과 보상의 대부분이 이전되면 금융리스, 그렇지 않으면 운용리스로 분류한다. (K-IFRS 제1116호) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "회계학"],
  ["[회계] 연결재무제표에서 지배력의 판단 요소는?", "피투자자에 대한 힘, 변동이익에 대한 노출, 힘을 이용해 이익에 영향을 미칠 능력이 있어야 한다. (K-IFRS 제1110호) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "회계학"],
  ["[회계] 영업권 손상검사의 단위는?", "영업권은 현금창출단위 또는 그 집합에 배분해 매년 손상검사를 하고, 손상차손은 환입하지 않는다. (K-IFRS 제1036호) (직접 작성한 개념 카드, 2026-12-28 확인·작성)", "회계학"],
];

const q63 = (
  id: string, subject: Question["subject"], unit: string, stem: string,
  choices: string[], answerIndex: number, explanation: string,
): Question => ({
  id, subject, unit, stem, choices, answerIndex,
  explanation: `${explanation} (직접 작성한 연습 문제)`,
  source: "sample", createdAt: new Date().toISOString(),
});

export const batch63Questions: Question[] = [
  q63("public-q-b63-1", "민법", "총칙", "[연습용] 권한을 넘은 표현대리가 성립하기 위한 상대방의 요건은? (민법 제126조)", ["선의·무과실이어야 한다", "선의이면 족하다", "악의여도 된다", "등기가 필요하다", "본인의 추인이 필요하다"], 0, "상대방이 권한이 있다고 믿을 정당한 이유, 즉 선의·무과실이 필요하다. (민법 제126조)"),
  q63("public-q-b63-2", "민법", "총칙", "[연습용] 악의의 부당이득 수익자가 반환해야 하는 범위는? (민법 제748조)", ["현존 이익만", "받은 이익만", "받은 이익과 이자, 손해가 있으면 배상", "원본의 절반", "반환 의무가 없다"], 2, "악의 수익자는 이익에 이자를 붙여 반환하고 손해를 배상한다. (민법 제748조)"),
  q63("public-q-b63-3", "민법", "저당권", "[연습용] 공동저당에서 경매 대가의 부담 비율 기준은? (민법 제368조)", ["각 부동산의 가액 비율", "등기 순서", "채권자 선택", "면적 비율", "설정 순서"], 0, "각 부동산의 가액에 비례해 채권을 나눠 부담한다. (민법 제368조)"),
  q63("public-q-b63-4", "민법", "총칙", "[연습용] 배우자의 유류분 비율은? (민법 제1112조)", ["법정상속분의 1/3", "법정상속분의 1/4", "법정상속분 전부", "법정상속분의 1/2", "유류분이 없다"], 3, "직계비속과 배우자는 법정상속분의 1/2이다. (민법 제1112조)"),
  q63("public-q-b63-5", "경제학원론", "소비자이론", "[연습용] 한계효용이 체감할 때 수요곡선이 우하향하는 이유는?", ["소득이 늘어서", "공급이 줄어서", "가격이 고정돼서", "추가 소비의 지불 의사가 낮아져서", "세금이 붙어서"], 3, "한계효용 감소로 추가 단위에 대한 지불 의사가 낮아진다."),
  q63("public-q-b63-6", "경제학원론", "시장구조", "[연습용] 독점기업의 이윤극대화 생산량 조건은?", ["가격=한계비용", "가격=평균비용", "평균비용 최소", "총수입 최대", "한계수입=한계비용"], 4, "한계수입과 한계비용이 같은 지점에서 생산량을 정한다."),
  q63("public-q-b63-7", "경제학원론", "거시경제", "[연습용] 물가 상승과 산출 감소가 함께 나타나는 현상은?", ["디플레이션", "호황", "스태그플레이션", "유동성함정", "구축효과"], 2, "비용 상승으로 총공급이 줄 때 나타나는 스태그플레이션이다."),
  q63("public-q-b63-8", "경제학원론", "거시경제", "[연습용] 원화 약세(환율 상승)가 수입에 미치는 일반적인 영향은?", ["수입이 늘기 쉽다", "영향이 없다", "수입품 원화 가격이 싸진다", "수출이 줄기 쉽다", "수입이 줄기 쉽다"], 4, "수입품의 원화 표시 가격이 비싸져 수입이 줄기 쉽다."),
  q63("public-q-b63-9", "부동산학원론", "부동산 가격원칙", "[연습용] 부동산 가격의 이중성에서 용익의 대가는?", ["교환가격", "공시지가", "감가액", "재조달원가", "임료"], 4, "가격은 교환의 대가와 용익의 대가인 임료로 나뉜다."),
  q63("public-q-b63-10", "부동산학원론", "수익환원법", "[연습용] 여러 기간 현금흐름을 할인해 가치를 구하는 방법은?", ["직접환원법", "거래사례비교법", "원가법", "할인현금흐름분석법", "공시지가기준법"], 3, "DCF법은 기간별 현금흐름을 할인율로 현재가치화한다."),
  q63("public-q-b63-11", "부동산학원론", "수익환원법", "[연습용] 토지 잔여법에서 토지 수익을 구하는 방식은?", ["전체 수익에서 건물 귀속분을 뺀다", "토지 수익에 건물 수익을 더한다", "임대료를 면적으로 나눈다", "재조달원가에서 감가액을 뺀다", "공시지가에 보정률을 곱한다"], 0, "복합부동산 수익에서 건물 귀속분을 제외한 나머지가 토지 수익이다."),
  q63("public-q-b63-12", "부동산학원론", "부동산 시장", "[연습용] 부동산 시장 실패의 원인으로 보기 어려운 것은?", ["정보 비대칭", "외부효과", "완전경쟁", "독과점", "공공재 성격"], 2, "완전경쟁은 시장 실패의 원인이 아니다."),
  q63("public-q-b63-13", "감정평가관계법규", "관계법규 기타", "[연습용] 감정평가 수수료 기준을 정하는 법령은?", ["민법", "감정평가법", "건축법", "공간정보법", "도시정비법"], 1, "감정평가업자의 업무와 수수료는 감정평가법이 정한다."),
  q63("public-q-b63-14", "감정평가관계법규", "부동산 가격공시에 관한 법률", "[연습용] 개별주택가격을 결정·공시하는 주체는?", ["국토교통부장관", "시·도지사", "한국부동산원장", "감정평가법인", "시장·군수·구청장"], 4, "개별주택가격은 시장·군수·구청장이 결정·공시한다. (부동산공시법)"),
  q63("public-q-b63-15", "감정평가관계법규", "토지보상법", "[연습용] 잔여지 보상을 청구할 수 있는 경우는?", ["잔여지 가격이 오른 경우", "잔여지의 종래 목적 사용이 곤란해진 경우", "사업이 취소된 경우", "협의가 성립한 경우", "토지가 전부 취득된 경우"], 1, "잔여지 가치 하락이나 종래 목적 사용 곤란 시 보상 대상이 된다. (토지보상법)"),
  q63("public-q-b63-16", "감정평가관계법규", "국토계획법", "[연습용] 지구단위계획의 근거 법령은?", ["국토계획법", "건축법", "토지보상법", "부동산공시법", "감정평가법"], 0, "지구단위계획은 국토계획법상 도시·군관리계획의 하나다."),
  q63("public-q-b63-17", "회계학", "매출채권", "[연습용] 매출채권 손실충당금의 측정 기준은?", ["실제 대손 발생액만", "기대신용손실", "매출액의 일정 비율 고정", "공정가치 변동", "원가"], 1, "기대신용손실을 추정해 손실충당금을 인식한다. (K-IFRS 제1109호)"),
  q63("public-q-b63-18", "회계학", "리스", "[연습용] 리스이용자가 사용권자산을 인식하지 않을 수 있는 경우는?", ["장기 리스", "부동산 리스", "단기·소액 리스", "금융리스", "모든 리스"], 2, "단기리스와 소액자산 리스는 인식 면제를 선택할 수 있다. (K-IFRS 제1116호)"),
  q63("public-q-b63-19", "회계학", "자본", "[연습용] 지배력 판단에 필요하지 않은 요소는?", ["피투자자에 대한 힘", "변동이익에 대한 노출", "힘으로 이익에 영향을 미칠 능력", "지분율 100%", "관련 활동 지시 능력"], 3, "지분율 100%는 지배력의 필수 요건이 아니다. (K-IFRS 제1110호)"),
  q63("public-q-b63-20", "회계학", "유형자산", "[연습용] 영업권 손상차손의 환입 가능 여부는?", ["다음 해 환입 가능", "환입할 수 없다", "공정가치 회복 시 환입", "5년 뒤 환입", "항상 환입"], 1, "영업권 손상차손은 후속 기간에 환입하지 않는다. (K-IFRS 제1036호)"),
];

const essay63 = (
  id: string, subject: EssayQuestion["subject"], title: string, prompt: string,
  law: [string, string[]][], ai: [string, string[]][],
): EssayQuestion => ({
  id, subject, title: `[연습] ${title}`, prompt: `${prompt} (직접 작성한 연습 문항이며 공식 기준이 아니다.)`,
  modelAnswer: "직접 작성한 예시 목차입니다. 공식 모범답안·채점기준이 아닙니다.",
  rubric: [
    ...law.map(([name, keywords], i) => ({
      id: `r${i + 1}`, name, maxScore: 6, axis: "law" as const, keywords,
      legalBasis: name,
    })),
    ...ai.map(([name, keywords], i) => ({
      id: `a${i + 1}`, name, maxScore: 6, axis: "ai" as const, keywords,
    })),
  ],
  source: "sample", createdAt: new Date().toISOString(),
});

export const batch63Essays: EssayQuestion[] = [
  essay63("public-essay-dcf63", "감정평가실무", "수익방식의 직접환원법과 DCF법 비교",
    "수익성 부동산 감정평가에서 직접환원법과 할인현금흐름분석법의 적용 조건과 유의점을 비교해 논하시오.",
    [["수익방식과 감정평가에 관한 규칙 제11조", ["수익방식"]], ["순수익 산정과 필요제경비(감정평가에 관한 규칙 제11조)", ["순수익"]], ["환원율·할인율 결정 근거(감정평가에 관한 규칙 제11조)", ["환원율", "할인율"]]],
    [["현금흐름 예측의 불확실성", ["불확실성"]], ["복귀가액 산정의 타당성", ["복귀가액"]]]),
  essay63("public-essay-market63", "감정평가이론", "부동산 시장의 불완전성과 가격 형성",
    "부동산 시장의 불완전성이 가격 형성에 미치는 영향을 설명하고, 감정평가에서 이를 어떻게 반영해야 하는지 논하시오.",
    [["시장가치 개념과 감정평가에 관한 규칙 제2조", ["시장가치"]], ["거래사례비교법과 사정보정(감정평가에 관한 규칙 제14조)", ["사정보정"]], ["시산가액 조정과 규칙 제12조", ["합리성"]]],
    [["정보 비대칭과 가격 왜곡", ["정보"]], ["평가사의 시장 분석 역할", ["분석"]]]),
  essay63("public-essay-remain63", "감정평가 및 보상법규", "잔여지 보상과 매수 청구의 요건",
    "공익사업으로 토지 일부가 취득된 경우 잔여지 손실 보상과 잔여지 매수 청구의 요건·절차를 논하시오.",
    [["잔여지 보상과 토지보상법 제73조", ["잔여지"]], ["협의와 재결 절차(토지보상법 제26조·제28조)", ["재결"]], ["보상액 산정 기준(토지보상법 제70조)", ["보상액"]]],
    [["종래 목적 사용 곤란의 판단", ["종래"]], ["소유자 청구의 시기", ["청구"]]]),
];
