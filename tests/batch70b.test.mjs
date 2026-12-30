import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  activeWrongQuestions,
  attemptSource,
  coreAttempts,
  officialAttempts,
  resolveAcceptedAnswers,
  subjectStats,
  uncertainQuestions,
  unitStats,
} from "../src/lib/quiz.ts";
import { wrongReasonStats } from "../src/lib/exam.ts";
import { recentActivity, smartSession } from "../src/lib/batch23.ts";
import { buildTodayQueue } from "../src/lib/queue.ts";
import { seedState } from "../src/lib/seed.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const q = (id, source, extra = {}) => ({
  id, subject: "민법", stem: id, choices: ["a", "b", "c", "d", "e"],
  answerIndex: 0, explanation: "", source, createdAt: "", unit: "총칙", ...extra,
});
const a = (id, questionId, correct, extra = {}) => ({
  id, questionId, subject: "민법", selected: correct ? 0 : 1, correct,
  at: "2026-12-30T00:00:00Z", ...extra,
});

test("배치 70b: 스냅샷이 있으면 문제 삭제·출처 변경과 무관하게 풀이 시점 출처로 센다", () => {
  const questions = [q("core-1", "official"), q("rel-1", "related")];
  const attempts = [
    a("a1", "core-1", false, { source: "official" }),
    // 관련 문제가 목록에서 사라진 상태(삭제·팩 미적용 복원)
    a("a2", "rel-gone", true, { source: "related" }),
    // 스냅샷이 현재 문제 출처보다 우선한다
    a("a3", "rel-1", true, { source: "official" }),
    a("a4", "core-1", true, { source: "related" }),
  ];
  assert.deepEqual(coreAttempts(attempts, questions).map((x) => x.id), ["a1", "a3"]);
  assert.deepEqual(officialAttempts(attempts, questions).map((x) => x.id), ["a1", "a3"]);
  assert.equal(attemptSource(attempts[1], questions), "related");
});

test("배치 70b: 스냅샷 없는 구버전 기록은 현재 문제 출처로 역추적한다", () => {
  const questions = [q("core-1", "official"), q("rel-1", "related"), q("sam-1", "sample")];
  const attempts = [
    a("a1", "core-1", true),
    a("a2", "rel-1", true),
    a("a3", "sam-1", false),
    a("a4", "deleted", true), // 출처 불명: 기존처럼 core에 남고 공식에는 안 들어간다
  ];
  assert.deepEqual(coreAttempts(attempts, questions).map((x) => x.id), ["a1", "a3", "a4"]);
  assert.deepEqual(officialAttempts(attempts, questions).map((x) => x.id), ["a1"]);
  // 문제 목록 없이 불러도 스냅샷 관련 자격은 빠진다
  const civil = subjectStats([a("a5", "x", true, { source: "related" }), a("a6", "y", false, { source: "official" })])
    .find((s) => s.subject === "민법");
  assert.equal(civil.total, 1);
  assert.equal(civil.officialTotal, 1);
});

test("배치 70b: 과목·단원 통계가 연습 포함과 공식 기출 기준을 분리한다", () => {
  const questions = [q("off-1", "official"), q("sam-1", "sample"), q("usr-1", "user"), q("rel-1", "related")];
  const attempts = [
    a("a1", "off-1", true, { source: "official" }),
    a("a2", "off-1", false, { source: "official" }),
    a("a3", "sam-1", true, { source: "sample" }),
    a("a4", "usr-1", true, { source: "user" }),
    a("a5", "rel-1", true, { source: "related" }),
  ];
  const civil = subjectStats(attempts, questions).find((s) => s.subject === "민법");
  assert.equal(civil.total, 4, "연습 포함은 샘플·직접 등록·공식 합산, 관련 제외");
  assert.equal(civil.accuracy, 75);
  assert.equal(civil.officialTotal, 2);
  assert.equal(civil.officialCorrect, 1);
  assert.equal(civil.officialAccuracy, 50);
  const unit = unitStats(questions, attempts).find((u) => u.unit === "총칙");
  assert.equal(unit.total, 4);
  assert.equal(unit.officialTotal, 2);
  assert.equal(unit.officialAccuracy, 50);
  const econ = subjectStats(attempts, questions).find((s) => s.subject === "경제학원론");
  assert.equal(econ.officialAccuracy, null);
});

test("배치 70b: 관련 자격 오답·애매는 오답 풀과 오늘 큐에서 빠진다", () => {
  const questions = [q("core-1", "official"), q("rel-1", "related"), q("rel-2", "related")];
  const notes = [
    { questionId: "core-1", wrongCount: 1, lastWrongAt: "", graduated: false, reason: "개념 부족" },
    { questionId: "rel-1", wrongCount: 2, lastWrongAt: "", graduated: false, reason: "암기 부족" },
    { questionId: "rel-2", wrongCount: 0, lastWrongAt: "", graduated: false, uncertain: true },
  ];
  assert.deepEqual(activeWrongQuestions(questions, notes).map((x) => x.id), ["core-1"]);
  assert.equal(uncertainQuestions(questions, notes).length, 0);
  // page.tsx가 넘기는 wrongCount = activeWrongQuestions 길이라 큐에 자동 반영된다
  const state = { ...seedState("2026-12-30"), questions, wrongNotes: notes };
  const queue = buildTodayQueue(state, "2026-12-30", {
    wrongCount: activeWrongQuestions(questions, notes).length,
    dueCardCount: 0,
  });
  assert.match(queue.find((t) => t.id === "wrong-review").detail, /오답 1문항/);
  // 관련 오답만 있으면 스마트 세션도 오답 우선순위를 잡지 않는다
  const relOnly = { ...state, wrongNotes: notes.slice(1), cards: [], answers: [] };
  assert.match(smartSession(relOnly, "2026-12-30")[0].title, /표본 쌓기/);
  // 틀린 이유 분포도 questions를 넘기면 관련 자격을 제외한다
  assert.deepEqual(wrongReasonStats(notes, questions), [{ reason: "개념 부족", count: 1 }]);
  assert.equal(wrongReasonStats(notes).length, 2, "인자 없으면 기존 동작");
});

test("배치 70b: 최근 활동이 풀이 출처를 표기한다", () => {
  const state = {
    ...seedState("2026-12-30"),
    questions: [q("off-1", "official"), q("rel-1", "related")],
    attempts: [
      a("a1", "off-1", true, { source: "official", at: "2026-12-30T03:00:00Z" }),
      a("a2", "rel-gone", false, { source: "related", at: "2026-12-30T02:00:00Z" }),
      a("a3", "sam-gone", true, { source: "sample", at: "2026-12-30T01:00:00Z" }),
      a("a4", "rel-1", true, { at: "2026-12-30T00:30:00Z" }), // 구버전 역추적
    ],
    answers: [], calcAttempts: [], clozeAttempts: [], mockExams: [], studyLogs: [],
  };
  const labels = recentActivity(state, 8).map((i) => i.label);
  assert.deepEqual(labels, [
    "민법 공식 기출 정답",
    "민법 관련 자격 오답",
    "민법 연습 정답",
    "민법 관련 자격 정답",
  ]);
});

test("배치 70b: 정답 변경 시 복수 정답 인정 목록이 옛값으로 남지 않는다", () => {
  const original = { answerIndex: 0, acceptedAnswers: [0, 2] };
  assert.deepEqual(resolveAcceptedAnswers(original, 0), [0, 2], "정답 유지면 보존");
  assert.deepEqual(resolveAcceptedAnswers(original, 0, [0]), [0], "폼에서 줄이면 반영");
  assert.equal(resolveAcceptedAnswers(original, 0, []), undefined, "전부 해제하면 단일 정답");
  assert.equal(resolveAcceptedAnswers(original, 1, []), undefined, "정답 변경+미선택이면 초기화");
  assert.deepEqual(resolveAcceptedAnswers(original, 1, [1, 3]), [1, 3], "다시 고른 목록만 인정");
  assert.equal(resolveAcceptedAnswers({ answerIndex: 2 }, 2), undefined);
});

test("배치 70b: store 정규화가 Attempt.source를 보존하고 잘못된 값은 버린다", () => {
  const state = {
    ...seedState("2026-12-30"),
    attempts: [
      a("a1", "rel-1", true, { source: "related" }),
      a("a2", "off-1", false, { source: "official" }),
      a("a3", "x", true, { source: "bogus" }),
    ],
  };
  const restored = parseImportedState(exportState(state));
  assert.equal(restored.attempts.find((x) => x.id === "a1").source, "related");
  assert.equal(restored.attempts.find((x) => x.id === "a2").source, "official");
  assert.equal(restored.attempts.find((x) => x.id === "a3").source, undefined);
});

test("배치 70b: QuizTab 배선(스냅샷 기록·분리 표기·편집 경고)", () => {
  const quiz = read("../src/components/QuizTab.tsx");
  assert.match(quiz, /source: current\.source/, "풀이 기록에 출처 스냅샷");
  assert.match(quiz, /공식 기출 기준/);
  assert.match(quiz, /연습 포함 정답률/);
  assert.match(quiz, /관련 자격 풀이는 양쪽 모두 제외/);
  assert.match(quiz, /resolveAcceptedAnswers\(original, form\.answerIndex, form\.acceptedAnswers\)/);
  assert.match(quiz, /복수 정답 인정 목록은 초기화됩니다/);
  assert.match(quiz, /원본·최종정답과 달라질 수 있습니다/);
});
