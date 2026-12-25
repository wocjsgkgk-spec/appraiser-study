import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const rel = JSON.parse(readFileSync("public/data/related1.json", "utf8"));

test("배치 59: 해설 메모 1,596문항(배치 60 반영 후)", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 1596);
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 326, "경제학원론": 269, "부동산학원론": 293,
    "감정평가관계법규": 438, "회계학": 270,
  });
});

test("배치 59: 관련 자격 기출 690문항, 감정평가사 기출과 구분", () => {
  assert.equal(rel.questions.length, 690);
  assert.ok(rel.questions.every((q) => q.source === "related"));
  assert.ok(rel.questions.every((q) => q.sourceMemo.includes("감정평가사 기출이 아닌 관련 자격 기출")));
  assert.ok(rel.questions.every((q) => q.sourceMemo.includes("공공누리 제1유형")));
  assert.ok(rel.questions.every((q) => q.acceptedAnswers.includes(q.answerIndex)));
  assert.equal(new Set(rel.questions.map((q) => q.id)).size, 690);
  const exams = {};
  for (const q of rel.questions) {
    const name = q.unit.split(" ")[0];
    exams[name] = (exams[name] ?? 0) + 1;
  }
  assert.deepEqual(exams, { "공인중개사": 240, "주택관리사보": 240, "공인노무사": 210 });
  // 감정평가사 공식 기출 id와 겹치지 않는다
  const officialIds = new Set(d1.questions.map((q) => q.id));
  assert.ok(rel.questions.every((q) => !officialIds.has(q.id)));
});

const { isLawGroupOpen, lawGroupRenderCount } = await import("../src/lib/batch59.ts");
const { quizPool } = await import("../src/lib/batch39.ts");
const { pickMockQuestions } = await import("../src/lib/exam.ts");

test("배치 59: 법령 그룹 지연 렌더링 판정", () => {
  const base = { lawName: "민법", openGroups: new Set(), searching: false, itemIds: ["a", "b"], focusId: null };
  assert.equal(isLawGroupOpen(base), false);
  assert.equal(isLawGroupOpen({ ...base, openGroups: new Set(["민법"]) }), true);
  assert.equal(isLawGroupOpen({ ...base, searching: true }), true);
  assert.equal(isLawGroupOpen({ ...base, focusId: "b" }), true);
  assert.equal(lawGroupRenderCount(100, undefined), 30);
  assert.equal(lawGroupRenderCount(100, 60), 60);
  assert.equal(lawGroupRenderCount(10, undefined), 10);
});

test("배치 59: 관련 기출은 전체·과목·모의 풀에서 분리된다", () => {
  const qs = [
    { id: "o1", subject: "민법", source: "official" },
    { id: "r1", subject: "민법", source: "related" },
  ];
  const args = { questions: qs, wrong: [], bookmark: [], uncertain: [], unitFilter: "", yearFilter: "", shuffleSeed: 1 };
  assert.deepEqual(quizPool({ ...args, mode: "all" }).map((q) => q.id), ["o1"]);
  assert.deepEqual(quizPool({ ...args, mode: "민법" }).map((q) => q.id), ["o1"]);
  assert.deepEqual(quizPool({ ...args, mode: "related" }).map((q) => q.id), ["r1"]);
  assert.ok(pickMockQuestions(qs, 10, 1).every((q) => q.source !== "related"));
});
