import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const d2 = JSON.parse(readFileSync("public/data/gichul2.json", "utf8"));
const g = await import("../src/lib/gichul.ts");
const pd = await import("../src/lib/publicData.ts");
const b61 = await import("../src/lib/batch61.ts");
const { seedState } = await import("../src/lib/seed.ts");
const TODAY = "2026-12-25";

test("배치 61: 해설 메모 240문항 추가, 총 2,245문항·과목 분포·잔여 275문항", () => {
  assert.equal(d1.questions.length, 2520);
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 2245); // 배치 60의 1,356 + 배치 61의 240
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 510, "경제학원론": 404, "부동산학원론": 412,
    "감정평가관계법규": 514, "회계학": 405,
  });
  const rest = d1.questions.filter((q) => !q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(rest.length, 275);
  assert.ok(memo.every((q) => q.explanation.includes("직접 작성 해설 메모(공식 해설 아님): ")));
  assert.ok(memo.every((q) => q.explanation.includes("공식 해설은 제공되지 않습니다")));
  for (const q of memo) {
    if (q.acceptedAnswers.length !== 1) continue;
    const body = q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1];
    if (body.includes("최종정답은")) {
      assert.ok(body.includes(`최종정답은 ${q.acceptedAnswers[0] + 1}번입니다`), q.id);
    }
  }
});

test("배치 61: 카드 374·연습 362·논술 69, 과목 균형·정답 분산·축 분리", () => {
  assert.equal(pd.publicCards(TODAY).length, 374);
  assert.equal(pd.publicQuestions().length, 362);
  assert.equal(pd.publicEssays().length, 69);
  const dist = pd.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 66, kind);
  }
  assert.deepEqual(dist.questionsBySubject, {
    "민법": 75, "경제학원론": 70, "부동산학원론": 70,
    "감정평가관계법규": 74, "회계학": 73,
  });
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 23, subject);
  }
  const freshQ = pd.publicQuestions().filter((q) => q.id.startsWith("public-q-b61-"));
  assert.equal(freshQ.length, 20);
  for (const q of freshQ) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
  }
  for (const essay of pd.publicEssays().filter((e) => e.id.includes("61"))) {
    assert.ok(essay.prompt.includes("공식 기준이 아니다"), essay.id);
    assert.equal(essay.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
});

test("배치 61: 해설 유무 필터와 커버리지 계산", () => {
  const qs = [
    { subject: "민법", source: "official", explanation: "공식 해설은 제공되지 않습니다. 직접 작성 해설 메모(공식 해설 아님): 근거" },
    { subject: "민법", source: "official", explanation: "공식 해설은 제공되지 않습니다." },
    { subject: "회계학", source: "sample", explanation: "직접 작성 해설 메모(공식 해설 아님): 근거" },
  ];
  assert.equal(b61.applyExplanationFilter(qs, "all").length, 3);
  assert.equal(b61.applyExplanationFilter(qs, "with").length, 1); // 배치 69: 연습 문제 제외, 공식 기출만
  assert.equal(b61.applyExplanationFilter(qs, "without").length, 1);
  assert.equal(b61.explanationFilterLabel("with"), "해설 있는 기출만");
  const cov = b61.explanationCoverage(qs);
  assert.deepEqual(cov, [
    { subject: "민법", total: 2, withMemo: 1, withoutMemo: 1, percent: 50 },
  ]);
  const quizTab = readFileSync("src/components/QuizTab.tsx", "utf8");
  assert.match(quizTab, /해설 유무 필터/);
  assert.match(quizTab, /applyExplanationFilter/);
});

test("배치 61 병합: 해설 확장분 반영·멱등·사용자 수정 보존", () => {
  const base = seedState(TODAY);
  const once = g.mergeGichulPack(base, d1.questions, d2.essays);
  assert.equal(
    once.state.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모")).length,
    2245,
  );
  const twice = g.mergeGichulPack(once.state, d1.questions, d2.essays);
  assert.equal(twice.addedQuestions, 0);
  assert.equal(twice.updatedItems, 0);
  const target = once.state.questions.find((q) => q.explanation.includes("직접 작성 해설 메모"));
  const edited = {
    ...once.state,
    questions: once.state.questions.map((q) =>
      q.id === target.id ? { ...q, explanation: "내 해설 메모" } : q),
  };
  const reapplied = g.mergeGichulPack(edited, d1.questions, d2.essays);
  assert.equal(
    reapplied.state.questions.find((q) => q.id === target.id).explanation,
    "내 해설 메모",
  );
  assert.ok(reapplied.preservedEdits >= 1);
});
