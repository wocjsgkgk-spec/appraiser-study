import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeSyncDownload, toSyncState } from "../src/lib/batch63.ts";
import {
  compareStored,
  contentFingerprint,
  essayPackContent,
  orderStoredCandidates,
  parseStoredEnvelope,
  questionPackContent,
  wrapStoredState,
} from "../src/lib/batch48.ts";
import { mergeGichulPack } from "../src/lib/gichul.ts";
import { mergePublicPack } from "../src/lib/publicData.ts";
import { checkPassword } from "../src/lib/auth.ts";

const baseState = (over = {}) => ({
  questions: [], essays: [], attempts: [], wrongNotes: [], answers: [],
  cards: [], statutes: [], usage: [], completions: {}, missionCompletions: {},
  mockExams: [], essayMocks: [], calcAttempts: [], clozeAttempts: [],
  studyLogs: [], quickNotes: [], planChecks: {}, packFingerprints: {},
  ...over,
});

test("배치 70 P0: 다운로드가 미업로드 로컬 편집을 서버 옛본으로 덮지 않는다", () => {
  // base = 확인 시점 로컬. 편집은 확인 전부터 로컬에 있었고 서버에는
  // 아직 업로드되지 않은 상태(감사 재현 시나리오).
  const local = baseState({
    cards: [
      { id: "c1", front: "고친 앞면", back: "뒷면", kind: "민법", intervalDays: 1, dueDate: "2026-12-31", reviews: 2, createdAt: "2026-12-01" },
      { id: "c2", front: "고친 앞면2", back: "뒷면2", kind: "민법", intervalDays: 1, dueDate: "2026-12-31", reviews: 1, createdAt: "2026-12-01" },
    ],
    wrongNotes: [
      { questionId: "q1", wrongCount: 2, lastWrongAt: "2026-12-29", graduated: true, reason: "조문 혼동", correctStreak: 3 },
      { questionId: "q2", wrongCount: 1, lastWrongAt: "2026-12-28", graduated: true },
    ],
    quickNotes: [{ id: "n1", text: "고친 메모", createdAt: "2026-12-29" }],
    answers: [{
      id: "ans1", essayId: "e1", text: "답안", createdAt: "2026-12-29",
      grade: { total: 20, items: [{ rubricId: "r1", score: 5, adjustedScore: 8 }] },
    }],
    attempts: [{ id: "a-local", questionId: "q1", at: "2026-12-29" }],
    examDates: { first: "2027-04-03", milestones: [{ id: "m1", label: "원서접수", date: "2027-02-01" }] },
    studyGoals: { weeklyFirst: 100 },
  });
  const remote = baseState({
    cards: [
      { id: "c1", front: "옛 앞면", back: "뒷면", kind: "민법", intervalDays: 1, dueDate: "2026-12-31", reviews: 2, createdAt: "2026-12-01" },
      // c2는 서버 복습 진행이 더 나감: 앞면은 로컬, 진행은 서버를 남긴다.
      { id: "c2", front: "옛 앞면2", back: "뒷면2", kind: "민법", intervalDays: 7, dueDate: "2027-01-05", reviews: 5, createdAt: "2026-12-01" },
    ],
    wrongNotes: [
      { questionId: "q1", wrongCount: 2, lastWrongAt: "2026-12-29", graduated: false, correctStreak: 0 },
      // q2는 서버 오답 활동이 더 나감(졸업 뒤 다시 틀림): 횟수는
      // 서버 기준, 졸업 여부는 더 나간 활동 쪽을 따른다.
      { questionId: "q2", wrongCount: 3, lastWrongAt: "2026-12-30", graduated: false, reason: "개념 부족" },
    ],
    quickNotes: [
      { id: "n1", text: "옛 메모", createdAt: "2026-12-29" },
      { id: "n-remote", text: "서버에만 있는 메모", createdAt: "2026-12-30" },
    ],
    answers: [{
      id: "ans1", essayId: "e1", text: "답안", createdAt: "2026-12-29",
      grade: { total: 20, items: [{ rubricId: "r1", score: 5 }] },
    }],
    attempts: [{ id: "a-remote", questionId: "q2", at: "2026-12-30" }],
    examDates: { first: "2027-04-03", milestones: [] },
    studyGoals: { weeklyFirst: 70 },
  });
  const merged = mergeSyncDownload(local, remote, local, { propagateDeletions: false });

  assert.equal(merged.cards.find((c) => c.id === "c1").front, "고친 앞면", "카드 앞면 편집 보존");
  const c2 = merged.cards.find((c) => c.id === "c2");
  assert.equal(c2.front, "고친 앞면2", "카드 앞면은 로컬");
  assert.equal(c2.reviews, 5, "카드 복습 진행은 더 나간 서버본");
  assert.equal(c2.dueDate, "2027-01-05");

  const q1 = merged.wrongNotes.find((n) => n.questionId === "q1");
  assert.equal(q1.graduated, true, "오답 졸업 보존");
  assert.equal(q1.reason, "조문 혼동", "오답 이유 보존");
  assert.equal(q1.correctStreak, 3, "연속 정답은 더 나간 쪽");
  assert.equal(q1.wrongCount, 2);
  const q2 = merged.wrongNotes.find((n) => n.questionId === "q2");
  assert.equal(q2.wrongCount, 3, "오답 횟수는 더 나간 쪽");
  assert.equal(q2.graduated, false, "졸업 뒤 서버 오답 활동이 더 나갔으면 졸업 해제 유지");
  assert.equal(q2.reason, "개념 부족");

  assert.equal(merged.quickNotes.find((n) => n.id === "n1").text, "고친 메모", "빠른메모 편집 보존");
  assert.ok(merged.quickNotes.some((n) => n.id === "n-remote"), "서버 전용 기록은 합집합으로 도착");
  assert.equal(
    merged.answers.find((a) => a.id === "ans1").grade.items[0].adjustedScore,
    8,
    "답안 조정점수 보존",
  );
  assert.deepEqual(merged.attempts.map((a) => a.id).sort(), ["a-local", "a-remote"], "풀이 합집합");
  assert.equal(merged.examDates.milestones[0].label, "원서접수", "시험 마일스톤 보존");
  assert.equal(merged.studyGoals.weeklyFirst, 100, "설정 로컬 보존");
});

test("배치 70: 로컬 설정이 비어 있으면 다운로드로 서버 설정을 받는다", () => {
  const local = baseState({ examDates: undefined, studyGoals: {}, queueOrder: [] });
  const remote = baseState({
    examDates: { first: "2027-04-03" },
    studyGoals: { weeklyFirst: 70 },
    queueOrder: ["q1"],
  });
  const merged = mergeSyncDownload(local, remote, local, { propagateDeletions: false });
  assert.deepEqual(merged.examDates, { first: "2027-04-03" });
  assert.deepEqual(merged.studyGoals, { weeklyFirst: 70 });
  assert.deepEqual(merged.queueOrder, ["q1"]);
});

test("배치 70: 팩 항목은 로컬 수정만 보존하고 미수정 복사본은 서버본을 받는다", () => {
  const packQ = {
    id: "g1", subject: "민법", stem: "지문", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, explanation: "해설", source: "official",
    createdAt: "2026-12-30", bookmarked: false,
  };
  const fingerprints = { g1: contentFingerprint(questionPackContent(packQ)) };
  // 로컬 미수정 + 서버에서 북마크·해설 수정 → 서버본 + 북마크 유지
  const local = baseState({ questions: [packQ], packFingerprints: fingerprints });
  const remote = baseState({
    questions: [{ ...packQ, explanation: "다른 기기 해설", bookmarked: true }],
    packFingerprints: fingerprints,
  });
  const merged = mergeSyncDownload(local, remote, local, { propagateDeletions: false });
  assert.equal(merged.questions[0].explanation, "다른 기기 해설");
  assert.equal(merged.questions[0].bookmarked, true);
  // 로컬 수정 → 로컬 보존
  const editedLocal = baseState({
    questions: [{ ...packQ, explanation: "내 해설" }],
    packFingerprints: fingerprints,
  });
  const merged2 = mergeSyncDownload(editedLocal, remote, editedLocal, { propagateDeletions: false });
  assert.equal(merged2.questions[0].explanation, "내 해설", "로컬 팩 수정 보존");
  assert.equal(merged2.questions[0].bookmarked, true, "북마크는 어느 쪽에든 있으면 유지");
});

test("배치 70: 다중 탭 재로딩(propagate=true) 3방향 동작은 그대로다", () => {
  const card = { id: "c1", front: "앞면", reviews: 1 };
  const base = baseState({ cards: [card], completions: { "2026-12-30": ["q1"] } });
  // 삭제 전파 유지
  const deleted = mergeSyncDownload(
    baseState({ cards: [], completions: {} }),
    baseState({ cards: [card], completions: { "2026-12-30": ["q1"] } }),
    base,
  );
  assert.equal(deleted.cards.length, 0);
  assert.deepEqual(deleted.completions, {});
  // 양쪽 다 고친 설정은 서버(다른 탭 최신본) 우선
  const baseWithSetting = baseState({ examDates: { first: "2027-04-03" } });
  const both = mergeSyncDownload(
    baseState({ examDates: { first: "2027-04-10" } }),
    baseState({ examDates: { first: "2027-05-01" } }),
    baseWithSetting,
  );
  assert.equal(both.examDates.first, "2027-05-01");
  // 오답 진행 비교에 졸업·연속 정답 포함: 횟수·시각 같아도 졸업한 쪽이 남는다
  const wrong = mergeSyncDownload(
    baseState({ wrongNotes: [{ questionId: "q1", wrongCount: 2, lastWrongAt: "2026-12-29", graduated: true, correctStreak: 3 }] }),
    baseState({ wrongNotes: [{ questionId: "q1", wrongCount: 2, lastWrongAt: "2026-12-29", graduated: false, correctStreak: 0 }] }),
  );
  assert.equal(wrong.wrongNotes[0].graduated, true);
});

test("배치 70 P0: 저장 후보는 savedAt 우선, generation은 보조다", () => {
  // 탭 로컬 카운터가 높은 옛 폴백본이 최신 본을 이기면 안 된다.
  const oldFallback = wrapStoredState('{"v":"old"}', 100, 1000);
  const newTab = wrapStoredState('{"v":"new"}', 1, 2000);
  const ordered = orderStoredCandidates(oldFallback, newTab);
  assert.equal(ordered[0].source, "local");
  assert.equal(ordered[0].savedAt, 2000);
  assert.ok(compareStored(parseStoredEnvelope(newTab), parseStoredEnvelope(oldFallback)) > 0);
  // 같은 savedAt이면 generation, 그것도 같으면 IndexedDB 우선
  const a = wrapStoredState('{"v":"a"}', 5, 2000);
  const b = wrapStoredState('{"v":"b"}', 3, 2000);
  assert.equal(orderStoredCandidates(b, a)[0].source, "local");
  assert.equal(orderStoredCandidates(a, b)[0].source, "idb");
  // 구버전 원문(savedAt=0)은 시각 있는 봉투보다 옛것이다
  assert.equal(orderStoredCandidates('{"v":"legacy"}', newTab)[0].source, "local");
  assert.equal(orderStoredCandidates('{"v":1}', '{"v":2}')[0].source, "idb");
});

test("배치 70 P1: 팩 지문 단일 정의가 전 필드를 포함하고 북마크는 제외한다", () => {
  const q = {
    id: "g1", subject: "민법", stem: "지문", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, acceptedAnswers: [0], explanation: "해설", source: "official",
    createdAt: "2026-12-30", year: 2026, examRound: 37, examNumber: 1,
    needsOriginal: false, difficulty: "중", sourceMemo: "출처", bookmarked: false,
  };
  const fp = (over) => contentFingerprint(questionPackContent({ ...q, ...over }));
  const base = fp({});
  assert.notEqual(fp({ difficulty: "상" }), base, "difficulty 포함");
  assert.notEqual(fp({ acceptedAnswers: [0, 2] }), base, "acceptedAnswers 포함");
  assert.notEqual(fp({ examRound: 36 }), base, "examRound 포함");
  assert.notEqual(fp({ examNumber: 2 }), base, "examNumber 포함");
  assert.notEqual(fp({ needsOriginal: true }), base, "needsOriginal 포함");
  assert.equal(fp({ bookmarked: true }), base, "bookmarked는 사용자 상태라 제외");
  assert.equal(fp({ createdAt: "2027-01-01" }), base, "createdAt 제외");
  assert.equal(
    contentFingerprint(questionPackContent({ ...q, acceptedAnswers: [] })),
    contentFingerprint(questionPackContent({ ...q, acceptedAnswers: undefined })),
    "빈 acceptedAnswers와 없음은 동일",
  );
  const essay = {
    id: "e1", subject: "감정평가이론", title: "제목", prompt: "논하시오",
    rubric: [], source: "official", createdAt: "2026-12-30",
    year: 2026, examRound: 37, examNumber: 1,
  };
  assert.notEqual(
    contentFingerprint(essayPackContent({ ...essay, examRound: 36 })),
    contentFingerprint(essayPackContent(essay)),
    "논술 examRound 포함",
  );
});

test("배치 70 P1: 기출·공개 팩·동기화가 같은 지문 정의를 공유한다", () => {
  // 기출 팩 적용 뒤 미수정 항목은 동기화 업로드에서 본문이 빠지고,
  // difficulty만 고쳐도 수정으로 판정돼 본문째 올라간다.
  const packQ = {
    id: "gichul1-test-70", subject: "민법", stem: "지문", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, acceptedAnswers: [0], explanation: "해설", source: "official",
    createdAt: "2026-12-30", year: 2026, examRound: 37, examNumber: 1,
    needsOriginal: false, difficulty: "중", sourceMemo: "출처",
  };
  const applied = mergeGichulPack(baseState(), [packQ], []).state;
  assert.equal(toSyncState(applied).questions.length, 0, "미수정 기출은 업로드 제외");
  const difficultyEdited = {
    ...applied,
    questions: applied.questions.map((x) => ({ ...x, difficulty: "상" })),
  };
  assert.equal(toSyncState(difficultyEdited).questions.length, 1, "difficulty 수정은 본문 포함");
  const bookmarked = {
    ...applied,
    questions: applied.questions.map((x) => ({ ...x, bookmarked: true })),
  };
  assert.equal(toSyncState(bookmarked).questions.length, 1, "북마크는 본문 포함(기존 규칙)");

  // 공개 팩 재적용은 미수정 시 보존 오판이 없고, difficulty 수정은 보존된다.
  const packApplied = mergePublicPack(baseState(), "2026-12-30").state;
  const reapplied = mergePublicPack(packApplied, "2026-12-30");
  assert.equal(reapplied.preservedEdits, 0, "미수정 재적용은 보존 오판 없음");
  const target = packApplied.questions[0];
  const edited = {
    ...packApplied,
    questions: packApplied.questions.map((x) =>
      x.id === target.id ? { ...x, difficulty: x.difficulty === "상" ? "하" : "상" } : x),
  };
  const preserved = mergePublicPack(edited, "2026-12-30");
  assert.ok(preserved.preservedEdits >= 1, "difficulty 수정은 보존 판정");
  assert.equal(
    preserved.state.questions.find((x) => x.id === target.id).difficulty,
    edited.questions.find((x) => x.id === target.id).difficulty,
  );
});

test("배치 70 P2: 비문자열 비밀번호 입력이 throw하지 않는다", () => {
  const prev = process.env.APP_PASSWORD;
  process.env.APP_PASSWORD = "test-password-70";
  try {
    assert.equal(checkPassword(123), false);
    assert.equal(checkPassword(null), false);
    assert.equal(checkPassword(undefined), false);
    assert.equal(checkPassword({}), false);
    assert.equal(checkPassword("wrong"), false);
    assert.equal(checkPassword("test-password-70"), true);
  } finally {
    if (prev === undefined) delete process.env.APP_PASSWORD;
    else process.env.APP_PASSWORD = prev;
  }
  const route = readFileSync(
    new URL("../src/app/api/auth/route.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /typeof \(body as \{ password\?: unknown \}\)\.password === "string"/);
});
