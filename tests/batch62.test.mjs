import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const d2 = JSON.parse(readFileSync("public/data/gichul2.json", "utf8"));
const g = await import("../src/lib/gichul.ts");
const pd = await import("../src/lib/publicData.ts");
const b61 = await import("../src/lib/batch61.ts");
const b62 = await import("../src/lib/batch62.ts");
const { seedState } = await import("../src/lib/seed.ts");
const TODAY = "2026-12-25";

test("배치 62: 해설 메모 240문항 추가, 총 2,245문항·과목 분포·잔여 275문항", () => {
  assert.equal(d1.questions.length, 2520);
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 2245); // 배치 61의 1,596 + 배치 62의 240
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 510, "경제학원론": 404, "부동산학원론": 412,
    "감정평가관계법규": 514, "회계학": 405,
  });
  const rest = d1.questions.filter((q) => !q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(rest.length, 275);
  for (const q of memo) {
    if (q.acceptedAnswers.length !== 1) continue;
    const body = q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1] ?? "";
    if (body.includes("최종정답은")) {
      assert.ok(body.includes(`최종정답은 ${q.acceptedAnswers[0] + 1}번입니다`), q.id);
    }
  }
});

test("배치 62: 해설 품질 구분(실질·보강 필요)과 보강 필요 필터", () => {
  const quality = b62.explanationQuality(
    d1.questions.map((q) => ({ ...q, source: "official" })),
  );
  assert.equal(quality.total, 2520);
  assert.equal(quality.withMemo, 2245);
  assert.equal(quality.thin, 170); // 배치67 보강 교체 반영
  assert.equal(quality.substantive, 2245 - 170);
  assert.equal(quality.withoutMemo, 275);
  const qs = [
    { explanation: "직접 작성 해설 메모(공식 해설 아님): 최종정답은 1번입니다. 근거" },
    { explanation: "직접 작성 해설 메모(공식 해설 아님): 「민법」 관련 문항입니다. 법령 탭 조문 원문에서 요건을 확인하고 각 보기와 대조하세요." },
    { explanation: "공식 해설은 제공되지 않습니다." },
  ];
  assert.equal(b62.isThinExplanationMemo(qs[0]), false);
  assert.equal(b62.isThinExplanationMemo(qs[1]), true);
  assert.equal(b62.hasSubstantiveMemo(qs[0]), true);
  assert.equal(b61.applyExplanationFilter(qs, "thin").length, 1);
  assert.equal(b61.explanationFilterLabel("thin"), "해설 보강 필요만");
  const quizTab = readFileSync("src/components/QuizTab.tsx", "utf8");
  assert.match(quizTab, /해설 보강 필요만/);
  assert.match(quizTab, /explanationQuality/);
});

test("배치 62: 카드 374·연습 362·논술 69, 과목 균형·정답 분산·축 분리", () => {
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
  const freshQ = pd.publicQuestions().filter((q) => q.id.startsWith("public-q-b62-"));
  assert.equal(freshQ.length, 20);
  const positions = [0, 0, 0, 0, 0];
  for (const q of freshQ) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.ok(q.explanation.includes("직접 작성한 연습 문제"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
    positions[q.answerIndex] += 1;
  }
  assert.deepEqual(positions, [4, 4, 4, 4, 4]);
  for (const essay of pd.publicEssays().filter((e) => e.id.includes("62"))) {
    assert.ok(essay.prompt.includes("공식"), essay.id);
    assert.equal(essay.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
});

test("배치 62 병합: 해설 확장분 반영·멱등·사용자 수정 보존", () => {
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
