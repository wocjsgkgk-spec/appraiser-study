import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const g = await import("../src/lib/gichul.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { parseImportedState, exportState } = await import("../src/lib/store.ts");
const { scoreMock } = await import("../src/lib/exam.ts");

const d1 = JSON.parse(readFileSync(new URL("../public/data/gichul1.json", import.meta.url), "utf8"));
const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));
const idx = JSON.parse(readFileSync(new URL("../public/data/gichul-index.json", import.meta.url), "utf8"));

test("배치 49·50 기출 데이터셋: 1차 2520·2차 156·색인 범위", () => {
  assert.equal(d1.questions.length, 2520);
  assert.equal(d2.essays.length, 156);
  const byYear = {};
  for (const q of d1.questions) byYear[q.year] = (byYear[q.year] ?? 0) + 1;
  assert.deepEqual(byYear, { 2014: 160, 2015: 160, 2016: 200, 2017: 200, 2018: 200, 2019: 200, 2020: 200, 2021: 200, 2022: 200, 2023: 200, 2024: 200, 2025: 200, 2026: 200 });
  for (const q of d1.questions) {
    assert.equal(q.source, "official");
    assert.equal(q.choices.length, 5);
    assert.ok(q.stem && q.choices.every(Boolean));
    assert.ok(q.sourceMemo.includes("공공누리"));
    assert.ok(q.explanation.includes("공식 해설은 제공되지 않습니다"));
  }
  assert.equal(new Set(d1.questions.map((q) => q.id)).size, 2520);
  assert.equal(new Set(d2.essays.map((e) => e.id)).size, 156);
  for (const e of d2.essays) {
    assert.equal(e.source, "official");
    assert.ok(e.prompt.includes("공식 모범답안·채점기준은 공개되지 않아"));
    assert.ok(e.rubric.some((r) => r.axis === "law"));
    assert.ok(e.rubric.some((r) => r.axis === "ai"));
    assert.ok([10,15,20,30,35,40].includes(Math.round(e.rubric.reduce((a, r) => a + r.maxScore, 0)))); // 배치 78 실제 배점
  }
  // 스캔본으로 빠진 범위가 기록돼 있다.
  assert.equal(d2.skipped.length, 0); // 배치 56 전 문항 반영
  assert.ok(idx.items.length >= 40);
  assert.ok(idx.items.every((i) => i.year >= 2008 && i.year <= 2026));
});

test("배치 49 복수·전원 정답 채점", () => {
  const multi = d1.questions.filter((q) => q.acceptedAnswers.length > 1);
  assert.ok(multi.length >= 8);
  for (const q of multi) {
    for (const a of q.acceptedAnswers) assert.equal(g.isCorrectAnswer(q, a), true);
  }
  const all = multi.find((q) => q.acceptedAnswers.length === 5);
  assert.ok(all);
  assert.equal(g.acceptedAnswerLabel(all), "전원 정답");
  const rec = scoreMock([all], { [all.id]: 4 }, 60, "2026-12-24T00:00:00Z", "m1");
  assert.equal(rec.correct, 1);
});

test("배치 49 병합 멱등성·사용자 수정 보존·백업 왕복", () => {
  const base = seedState("2026-12-24");
  const once = g.mergeGichulPack(base, d1.questions, d2.essays);
  assert.equal(once.addedQuestions, 2520);
  assert.equal(once.addedEssays, 156);
  assert.deepEqual(g.gichulCounts(once.state), { questions: 2520, essays: 156, related: 0 });

  const twice = g.mergeGichulPack(once.state, d1.questions, d2.essays);
  assert.equal(twice.addedQuestions, 0);
  assert.equal(twice.addedEssays, 0);
  assert.equal(twice.state.questions.length, once.state.questions.length);

  // 사용자가 기출 해설을 직접 고치면 재적용해도 보존된다.
  const target = once.state.questions.find((q) => q.source === "official");
  const edited = {
    ...once.state,
    questions: once.state.questions.map((q) =>
      q.id === target.id ? { ...q, explanation: "내 해설 메모", bookmarked: true } : q),
  };
  const reapplied = g.mergeGichulPack(edited, d1.questions, d2.essays);
  const kept = reapplied.state.questions.find((q) => q.id === target.id);
  assert.equal(kept.explanation, "내 해설 메모");
  assert.equal(kept.bookmarked, true);
  assert.ok(reapplied.preservedEdits >= 1);

  // 백업 내보내기→가져오기 왕복에서 기출 필드가 살아남는다.
  const restored = parseImportedState(exportState(once.state));
  assert.ok(restored);
  assert.deepEqual(g.gichulCounts(restored), { questions: 2520, essays: 156, related: 0 });
  const rq = restored.questions.find((q) => q.acceptedAnswers?.length === 5);
  assert.ok(rq);
  assert.equal(rq.source, "official");
});
