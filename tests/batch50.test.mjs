import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const g = await import("../src/lib/gichul.ts");
const { seedState } = await import("../src/lib/seed.ts");

const d1 = JSON.parse(readFileSync(new URL("../public/data/gichul1.json", import.meta.url), "utf8"));
const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));
const idx = JSON.parse(readFileSync(new URL("../public/data/gichul-index.json", import.meta.url), "utf8"));

test("배치 50 기출 확장: 2014~2020년 반영, 2021·2022 스캔본 제외", () => {
  const byYear = {};
  for (const q of d1.questions) byYear[q.year] = (byYear[q.year] ?? 0) + 1;
  assert.equal(byYear[2014], 160); // 4과목 체제
  assert.equal(byYear[2015], 160);
  for (const y of [2016, 2017, 2018, 2019, 2020]) assert.equal(byYear[y], 200);
  assert.equal(byYear[2021], 200); // 배치 56 육안 검수 반영
  assert.equal(byYear[2022], 200);
  const added = d1.questions.filter((q) => q.year >= 2014 && q.year <= 2020);
  assert.equal(added.length, 1320);
  for (const q of added) {
    assert.equal(q.source, "official");
    assert.equal(q.choices.length, 5);
    assert.ok(q.stem && q.choices.every(Boolean));
    assert.ok(q.sourceMemo.includes("공공누리"));
    assert.ok(q.sourceMemo.includes("A형"));
    assert.ok(q.acceptedAnswers.length >= 1);
    assert.ok(q.acceptedAnswers.every((a) => a >= 0 && a <= 4));
  }
  // 복수·전원 정답이 인정 정답으로 들어 있다.
  const multi = added.filter((q) => q.acceptedAnswers.length > 1);
  assert.ok(multi.length >= 8);
  assert.ok(multi.some((q) => q.acceptedAnswers.length === 5));
});

test("배치 50 색인 확장: 2008~2026, 2014년 이전은 색인만", () => {
  assert.equal(idx.items.length, 63); // 배치 68: 2023년 1차 누락 복원
  assert.equal(Math.min(...idx.items.map((i) => i.year)), 2008);
  assert.equal(Math.max(...idx.items.map((i) => i.year)), 2026);
  assert.ok(idx.items.some((i) => i.year === 2008 && i.board === "gichul"));
  // 원문 반영은 공공누리 범위(2014년 이후)로 한정된다.
  assert.ok(d1.questions.every((q) => q.year >= 2014));
  assert.ok(g.GICHUL_COVERAGE.remaining.includes("2021·2022년"));
  assert.ok(g.GICHUL_COVERAGE.first.includes("2,520"));
});

test("배치 50 병합 멱등성·사용자 수정 보존 (확장 팩)", () => {
  const base = seedState("2026-12-24");
  const once = g.mergeGichulPack(base, d1.questions, d2.essays);
  assert.equal(once.addedQuestions, 2520);
  const twice = g.mergeGichulPack(once.state, d1.questions, d2.essays);
  assert.equal(twice.addedQuestions, 0);
  assert.equal(twice.state.questions.length, once.state.questions.length);

  const target = once.state.questions.find((q) => q.year === 2016);
  const edited = {
    ...once.state,
    questions: once.state.questions.map((q) =>
      q.id === target.id ? { ...q, explanation: "내 해설 메모", bookmarked: true } : q),
  };
  const reapplied = g.mergeGichulPack(edited, d1.questions, d2.essays);
  const kept = reapplied.state.questions.find((q) => q.id === target.id);
  assert.equal(kept.explanation, "내 해설 메모");
  assert.equal(kept.bookmarked, true);
});
