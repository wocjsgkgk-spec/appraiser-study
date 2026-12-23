import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { seedState } = await import("../src/lib/seed.ts");
const {
  buildKnowledgeSnippets, selectTutorSnippets, snippetKindCounts,
  quizPool, quizFilterSummary, quizSessionSummary, quizProgressPercent,
} = await import("../src/lib/batch39.ts");

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("배치 39 튜터 근거: 2차 문항이 300건 절단에 빠지지 않는다", () => {
  const state = seedState("2026-12-23");
  const snippets = buildKnowledgeSnippets(state);
  const counts = snippetKindCounts(snippets);
  assert.ok(snippets.length > 300, `전체 근거 ${snippets.length}건`);
  assert.equal(counts["조문"], state.statutes.length);
  assert.equal(counts["암기 카드"], state.cards.length);
  assert.equal(counts["1차 문제"], state.questions.length);
  assert.equal(counts["2차 문제"], state.essays.length);
  assert.ok(counts["2차 문제"] > 0);
});

test("배치 39 튜터 순위화: 2차 문항 제목으로 물으면 2차 근거가 잡힌다", () => {
  const state = seedState("2026-12-23");
  const snippets = buildKnowledgeSnippets(state);
  const essay = state.essays[0];
  const ranked = selectTutorSnippets(essay.title, snippets);
  assert.ok(ranked.length > 0 && ranked.length <= 8);
  assert.ok(ranked.some((r) => r.kind === "2차 문제"));
  assert.equal(ranked[0].citation, "S1");
});

test("배치 39 퀴즈 풀: 단원·연도 필터가 오답·북마크·애매 모드에도 걸린다", () => {
  const q = (id, unit, year) => ({
    id, subject: "민법", stem: id, choices: ["a", "b"], answerIndex: 0,
    explanation: "", unit, year, source: "user", createdAt: "2026-12-23T00:00:00Z",
  });
  const questions = [q("a", "물권", 2025), q("b", "채권", 2024), q("c", "물권", 2024)];
  const base = {
    questions, wrong: questions, bookmark: questions, uncertain: questions,
    unitFilter: "물권", yearFilter: "2024", shuffleSeed: 1,
  };
  for (const mode of ["all", "wrong", "bookmark", "uncertain", "민법"]) {
    assert.deepEqual(quizPool({ ...base, mode }).map((x) => x.id), ["c"], mode);
  }
  assert.equal(quizPool({ ...base, mode: "random", unitFilter: "", yearFilter: "" }).length, 3);
});

test("배치 39 필터 요약·세션·진행률 계산", () => {
  assert.equal(
    quizFilterSummary({ mode: "wrong", poolCount: 3, unitFilter: "물권", yearFilter: "2024", shuffleChoices: true }),
    "오답만 다시 풀기 3문항 · 단원 물권 · 2024년 · 보기 섞기 켜짐",
  );
  assert.deepEqual(quizSessionSummary(4, 3), { total: 4, correct: 3, rate: 75 });
  assert.deepEqual(quizSessionSummary(0, 0), { total: 0, correct: 0, rate: null });
  assert.equal(quizProgressPercent(0, 10), 10);
  assert.equal(quizProgressPercent(9, 10), 100);
  assert.equal(quizProgressPercent(0, 0), 0);
});

test("배치 39 화면 구조: 질문 먼저·필터 접이식·첫 화면 카드 추가 없음", () => {
  const tutor = read("../src/components/TutorTab.tsx");
  assert.ok(tutor.indexOf("질문하기") < tutor.indexOf("<LocalLlmPanel"));
  assert.match(tutor, /무료 로컬 LLM 연결 · 작은 작업/);
  assert.doesNotMatch(tutor, /slice\(0, 300\)/);
  const quiz = read("../src/components/QuizTab.tsx");
  assert.match(quiz, /quiz-filters/);
  assert.match(quiz, /이번 세션/);
  assert.match(quiz, /role="progressbar"/);
  const css = read("../src/app/globals.css");
  assert.match(css, /\.quiz-progress/);
  assert.match(css, /\.queue-item input\[type="checkbox"\]\{width:32px/);
});
