import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const b64 = await import("../src/lib/batch64.ts");
const pd = await import("../src/lib/publicData.ts");
const { isThinExplanationMemo } = await import("../src/lib/batch61.ts");
const TODAY = "2026-12-28";

test("배치 64: 해설 메모 120문항 추가·40문항 보강, 총 2,285문항·잔여 235문항", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 2285); // 배치 63의 1,956 + 배치 64의 120
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 510, "경제학원론": 410, "부동산학원론": 414,
    "감정평가관계법규": 514, "회계학": 437,
  });
  assert.equal(d1.questions.length - memo.length, 235);
  // 보강 필요(일반 안내 문구) 391 → 170(배치66·67·68 반영)
  const thin = memo.filter((q) => isThinExplanationMemo(q));
  assert.equal(thin.length, 0); // 배치 69 청산
  for (const q of memo) {
    if (q.acceptedAnswers.length !== 1) continue;
    const body = q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1] ?? "";
    if (body.includes("최종정답은")) {
      assert.ok(body.includes(`최종정답은 ${q.acceptedAnswers[0] + 1}번입니다`), q.id);
    }
  }
});

test("배치 64: 2차 문항 필터·정렬·스니펫", () => {
  const essays = pd.publicEssays();
  const official = b64.filterEssays(essays, { ...b64.DEFAULT_ESSAY_FILTER, source: "official" }, new Set());
  assert.equal(official.length, 0); // 팩 논술은 연습 문항만
  const sample = b64.filterEssays(essays, { ...b64.DEFAULT_ESSAY_FILTER, source: "sample" }, new Set());
  assert.equal(sample.length, essays.length);
  const unanswered = b64.filterEssays(
    essays, { ...b64.DEFAULT_ESSAY_FILTER, unansweredOnly: true },
    new Set(essays.slice(0, 5).map((e) => e.id)),
  );
  assert.equal(unanswered.length, essays.length - 5);
  const sorted = b64.sortEssaysForPicker([
    { id: "u", source: "user", subject: "감정평가실무", title: "t", prompt: "p", rubric: [], createdAt: "" },
    { id: "o1", source: "official", subject: "감정평가실무", title: "t", prompt: "p", rubric: [], createdAt: "", year: 2020, examNumber: 1 },
    { id: "o2", source: "official", subject: "감정평가실무", title: "t", prompt: "p", rubric: [], createdAt: "", year: 2026, examNumber: 1 },
    { id: "s", source: "sample", subject: "감정평가실무", title: "t", prompt: "p", rubric: [], createdAt: "" },
  ]);
  assert.deepEqual(sorted.map((e) => e.id), ["o2", "o1", "s", "u"]);
  assert.equal(b64.essayTopicSnippet("  짧은   지문 "), "짧은 지문");
  assert.ok(b64.essayTopicSnippet("가".repeat(50)).endsWith("…"));
  assert.deepEqual(b64.essayYears([{ year: 2020 }, { year: 2026 }, {}]), [2026, 2020]);
});

test("배치 64: 퀴즈 필터 자동 해제와 목록 전역 상한", () => {
  assert.deepEqual(
    b64.reconcileQuizFilters("물권", "2020", ["채권"], ["2021"]),
    { unit: "all", year: "all" },
  );
  assert.deepEqual(
    b64.reconcileQuizFilters("채권", "2021", ["채권"], ["2021"]),
    { unit: "채권", year: "2021" },
  );
  const capped = b64.capList([1, 2, 3, 4, 5], 2);
  assert.deepEqual(capped.visible, [1, 2]);
  assert.equal(capped.hidden, 3);
  assert.equal(b64.LIST_GLOBAL_CAP, 60);
});

test("배치 64: 카드 436·연습 412·논술 69", () => {
  assert.equal(pd.publicCards(TODAY).length, 436);
  assert.equal(pd.publicQuestions().length, 412);
  assert.equal(pd.publicEssays().length, 75);
  const dist = [0, 0, 0, 0, 0];
  for (const q of b64.batch64Questions) dist[q.answerIndex] += 1;
  assert.deepEqual(dist, [4, 4, 4, 4, 4]);
  for (const e of b64.batch64Essays) {
    assert.equal(e.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30);
    assert.equal(e.rubric.filter((r) => r.axis === "law").reduce((sum, r) => sum + r.maxScore, 0), 18);
  }
});
