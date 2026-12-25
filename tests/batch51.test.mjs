import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const g = await import("../src/lib/gichul.ts");
const pd = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");
const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));

test("배치 51: 2차 스캔본 OCR 전사 21문항, 총 156문항", () => {
  assert.equal(d2.essays.length, 156);
  const ocr = d2.essays.filter((e) => e.prompt.includes("OCR"));
  assert.equal(ocr.length, 21);
  for (const e of ocr) {
    assert.ok(e.year >= 2014);
    assert.ok(e.prompt.includes("공공누리"));
    assert.ok(e.prompt.includes("예시 기준"));
    assert.equal(e.rubric.reduce((a, r) => a + r.maxScore, 0), 30);
    assert.ok(e.rubric.some((r) => r.axis === "law"));
    assert.ok(e.rubric.some((r) => r.axis === "ai"));
  }
  assert.ok(g.GICHUL_COVERAGE.remaining.includes("2021·2022년 1차"));
});

test("배치 51: 카드 229·연습 217·논술 39 (배치 52 반영), 병합 멱등성", () => {
  assert.equal(pd.publicCards("2026-12-24").length, 294);
  assert.equal(pd.publicQuestions().length, 282);
  assert.equal(pd.publicEssays().length, 57);
  const base = seedState("2026-12-24");
  const once = pd.mergePublicPack(base, "2026-12-24");
  const twice = pd.mergePublicPack(once.state, "2026-12-24");
  assert.equal(twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
});
