import assert from "node:assert/strict";
import test from "node:test";
import { CALC_KIND_LABEL, generateCalcProblem, gradeCalc } from "../src/lib/calc.ts";
import { batch76CardRows, batch76Essays, batch76Questions, batch76Statutes } from "../src/lib/batch76.ts";
import { mergePublicPack, publicCards, publicEssays, publicQuestions, publicStatutes } from "../src/lib/publicData.ts";
import { seedState } from "../src/lib/seed.ts";

test("1 배치 76 데이터 규모와 중복 없음", () => {
  assert.equal(batch76CardRows.length, 62);
  assert.equal(batch76Questions.length, 50);
  assert.equal(batch76Essays.length, 6);
  assert.equal(batch76Statutes.length, 39);
  assert.equal(publicCards("2026-12-30").length, 498);
  assert.equal(publicQuestions().length, 462);
  assert.equal(publicEssays().length, 81);
  assert.equal(publicStatutes().length, 461);
  const fronts = publicCards("2026-12-30").map((c) => c.front);
  assert.equal(new Set(fronts).size, fronts.length);
  const statuteKeys = publicStatutes().map((s) => `${s.lawName}|${s.article}`);
  assert.equal(new Set(statuteKeys).size, statuteKeys.length);
});

test("2 배치 76 과목 균형과 정답 위치 분포", () => {
  const bySubject = {};
  for (const q of batch76Questions) bySubject[q.subject] = (bySubject[q.subject] ?? 0) + 1;
  assert.deepEqual(Object.values(bySubject).sort(), [10, 10, 10, 10, 10]);
  const answers = [0, 0, 0, 0, 0];
  for (const q of batch76Questions) answers[q.answerIndex] += 1;
  assert.deepEqual(answers, [10, 10, 10, 10, 10]);
  for (const q of batch76Questions) {
    assert.equal(q.choices.length, 5);
    assert.match(q.stem, /^\[연습용\]/);
    assert.match(q.explanation, /직접 작성한 연습 문제/);
  }
  const kinds = {};
  for (const [, , kind] of batch76CardRows) kinds[kind] = (kinds[kind] ?? 0) + 1;
  assert.equal(kinds["판례"], 12);
});

test("3 배치 76 논술 채점기준 법령/AI 축 분리", () => {
  for (const e of batch76Essays) {
    const law = e.rubric.filter((r) => r.axis === "law");
    const ai = e.rubric.filter((r) => r.axis === "ai");
    assert.equal(law.length, 3);
    assert.equal(ai.length, 2);
    assert.equal(e.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30);
    for (const r of law) assert.ok(r.legalBasis);
    assert.match(e.modelAnswer, /공식 모범답안·채점기준이 아닙니다/);
  }
});

test("4 계산 연습 8유형 생성·채점", () => {
  const kinds = Object.keys(CALC_KIND_LABEL);
  assert.equal(kinds.length, 12);
  for (const kind of kinds) {
    const problem = generateCalcProblem(kind, 76);
    assert.equal(problem.kind, kind);
    assert.ok(problem.steps.length >= 3);
    const grade = gradeCalc(problem, problem.steps.map((s) => String(s.expected)));
    assert.equal(grade.correct, grade.total, kind);
    assert.deepEqual(generateCalcProblem(kind, 76), problem);
  }
});

test("5 공개 자료 팩 재적용 멱등과 신규 자료 반영", () => {
  const first = mergePublicPack(seedState("2026-12-30"), "2026-12-30");
  const second = mergePublicPack(first.state, "2026-12-30");
  assert.equal(second.addedCards, 0);
  assert.equal(second.addedQuestions, 0);
  assert.equal(second.addedEssays, 0);
  assert.equal(second.addedStatutes, 0);
  assert.ok(first.state.cards.some((c) => c.kind === "판례"));
  assert.ok(first.state.statutes.some((s) => s.id.startsWith("public-statute-b76-")));
});

import { ruleBasedGrade } from "../src/lib/grading.ts";
import { tokenize } from "../src/lib/tutor.ts";
import { applyAttemptToWrongNotes } from "../src/lib/quiz.ts";
import { parseCalcInput } from "../src/lib/calc.ts";

test("배치 76 기능: 키워드 없는 공식 rubric도 답안 따라 점수가 갈리고 빈 답안은 0점", () => {
  const essay = { id: "x", subject: "감정평가 및 보상법규", title: "t", prompt: "토지보상법 제70조 잔여지 보상과 사업인정을 검토하시오.", source: "official", createdAt: "2026-12-30", modelAnswer: "토지보상법 제70조 사업인정 잔여지 보상", rubric: [
    { id: "a", name: "법령 근거", maxScore: 18, axis: "law", keywords: [], legalBasis: "토지보상법" },
    { id: "b", name: "쟁점", maxScore: 12, axis: "ai", keywords: [] },
  ] };
  assert.equal(ruleBasedGrade(essay, "").total, 0);
  const good = ruleBasedGrade(essay, "Ⅰ. 서론 토지보상법 제70조에 따라 잔여지 보상과 사업인정을 검토한다. ".repeat(10));
  const bad = ruleBasedGrade(essay, "모르겠다.");
  assert.ok(good.total > bad.total, `${good.total} > ${bad.total}`);
});

test("배치 76 기능: 튜터 토크나이저 조사·질문 어미 제거", () => {
  assert.ok(tokenize("수익환원법으로 가격은 어떻게 구하나요").includes("수익환원법"));
  assert.ok(tokenize("개발이익 배제 원칙이 뭔가요").includes("원칙"));
});

test("배치 76 기능: 오답 사다리는 기한 전 정답으로 오르지 않는다", () => {
  let notes = applyAttemptToWrongNotes([], "q1", false, "2026-12-30T09:00:00");
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-30T09:01:00", "sure");
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-30T09:02:00", "sure");
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-30T09:03:00", "sure");
  assert.equal(notes[0].graduated, false);
  assert.equal(notes[0].intervalDays, 1);
});

test("배치 76 기능: 계산 입력 억/만 단위 파싱", () => {
  assert.equal(parseCalcInput("3.5억"), 35000);
  assert.equal(parseCalcInput("35000만"), 35000);
  assert.equal(parseCalcInput("3억5000만"), 35000);
});

test("배치 76 기능: 팩 카드 due 14일 분산", () => {
  const dues = new Set(publicCards("2026-12-30").map((c) => c.dueDate));
  assert.ok(dues.size >= 10, `due 종류 ${dues.size}`);
});
