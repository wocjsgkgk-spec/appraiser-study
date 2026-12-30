import assert from "node:assert/strict";
import test from "node:test";
import { effectiveItemScore, finalGradeTotal } from "../src/lib/score.ts";
import { axisRates, essaySubjectRates, weakRubrics } from "../src/lib/analysis.ts";
import { essayAverageRate } from "../src/lib/exam.ts";
import { focusPlan } from "../src/lib/focus.ts";
import { seedState } from "../src/lib/seed.ts";

function gradedAnswer(overrides = {}) {
  return {
    id: "a1", essayId: "e1", text: "답안", createdAt: "2026-12-21T00:00:00.000Z",
    grade: {
      total: 10, maxTotal: 20, summary: "", provider: "rule-based",
      referenceOnly: true, gradedAt: "2026-12-21T00:00:00.000Z", annotations: [],
      items: [
        { rubricId: "r1", name: "쟁점 도출", axis: "law", score: 4, maxScore: 10, reason: "", missingKeywords: [], adjustedScore: 9 },
        { rubricId: "r2", name: "논리 전개", axis: "ai", score: 6, maxScore: 10, reason: "", missingKeywords: [] },
      ],
    },
    ...overrides,
  };
}

test("조정 점수: 배점 안으로 제한하고 최종 총점에 반영", () => {
  assert.equal(effectiveItemScore({ score: 4, maxScore: 10, adjustedScore: 99 }), 10);
  assert.equal(effectiveItemScore({ score: 4, maxScore: 10, adjustedScore: -2 }), 0);
  assert.equal(effectiveItemScore({ score: 4, maxScore: 10 }), 4);
  assert.equal(finalGradeTotal(gradedAnswer().grade), 15);
  assert.equal(finalGradeTotal({ total: 7, maxTotal: 20, items: [] }), 7);
});

test("약점·축·평균·과목 득점률이 조정 점수를 쓴다", () => {
  const answers = [gradedAnswer()];
  const weak = weakRubrics(answers);
  assert.equal(weak[0].name, "논리 전개"); // 60% < 조정 반영 90%
  assert.deepEqual(axisRates(answers), { law: 90, ai: 60 });
  assert.equal(essayAverageRate(answers), 75);
  const essays = [{ id: "e1", subject: "감정평가실무", title: "t", prompt: "", rubric: [], source: "user", createdAt: "" }];
  const rates = essaySubjectRates(essays, answers);
  assert.deepEqual(rates[0], { subject: "감정평가실무", rate: 75, count: 1 });
  assert.equal(rates[1].rate, null);
});

test("집중 과제: 기록 부족이면 표본 쌓기, 1차·2차 모두 포함", () => {
  const state = seedState("2026-12-21");
  const plan = focusPlan(state, "2026-12-21");
  assert.ok(plan.some((t) => t.side === "1차"));
  assert.ok(plan.some((t) => t.side === "2차"));
  assert.ok(plan.every((t) => t.title && t.detail && t.tab));
});

test("집중 과제: 약한 과목·약점 항목·오답·카드를 짚는다", () => {
  const state = seedState("2026-12-21");
  state.attempts = Array.from({ length: 5 }, (_, i) => ({
    id: `at${i}`, questionId: "q1", subject: "민법", selected: 0,
    correct: i === 0, at: "2026-12-20T00:00:00.000Z",
  }));
  // 배치 74: 집중 과제 오답 수는 activeWrongQuestions 기준이라
  // 실제 존재하는 문항 id를 써야 한다(삭제·관련 자격 문항 제외).
  state.wrongNotes = [{ questionId: state.questions[0].id, wrongCount: 2, lastWrongAt: "2026-12-20T00:00:00.000Z", graduated: false }];
  state.answers = [gradedAnswer(), gradedAnswer({ id: "a2" })];
  state.essays = [{ id: "e1", subject: "감정평가실무", title: "t", prompt: "", rubric: [], source: "user", createdAt: "" }];
  state.cards = [{ id: "c1", front: "앞", back: "뒤", kind: "기타", intervalDays: 1, dueDate: "2026-12-21", reviews: 0, createdAt: "" }];
  const plan = focusPlan(state, "2026-12-21");
  assert.ok(plan.some((t) => t.title.includes("민법")));
  assert.ok(plan.some((t) => t.title.includes("오답 1문항")));
  assert.ok(plan.some((t) => t.title.includes("논리 전개")));
  assert.ok(plan.some((t) => t.title.includes("감정평가실무")));
  assert.ok(plan.some((t) => t.side === "공통"));
});
