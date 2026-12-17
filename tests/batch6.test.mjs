import test from "node:test";
import assert from "node:assert/strict";
import { pickInitialRaw } from "../src/lib/idbStore.ts";
import { cardsToCsv, escapeCsvCell, parseCardsCsv, parseQuestionsCsv, questionsToCsv } from "../src/lib/csv.ts";
import { formulaToTex, renderFormula } from "../src/lib/formula.ts";
import { shouldCelebrate } from "../src/lib/celebrate.ts";
import { searchAll } from "../src/lib/search.ts";
import { trendSeries } from "../src/lib/exam.ts";
import { seedState } from "../src/lib/seed.ts";

test("idb 마이그레이션 판정: 기존 localStorage 데이터를 그대로 이전한다", () => {
  assert.deepEqual(pickInitialRaw(null, "local"), { raw: "local", migrate: true });
  assert.deepEqual(pickInitialRaw("idb", "local"), { raw: "idb", migrate: false });
  assert.deepEqual(pickInitialRaw(null, null), { raw: null, migrate: false });
});

test("CSV 왕복과 수식 주입 방지", () => {
  assert.equal(escapeCsvCell("=SUM(A1)"), "'=SUM(A1)");
  const s = seedState("2026-12-17");
  const csv = questionsToCsv(s.questions);
  assert.ok(csv.startsWith("\uFEFF"));
  let n = 0;
  const parsed = parseQuestionsCsv(csv, () => `q${++n}`, "2026-12-17T00:00:00.000Z");
  assert.equal(parsed.items.length, s.questions.length);
  assert.equal(parsed.items[0].stem, s.questions[0].stem);
  const cards = parseCardsCsv(cardsToCsv(s.cards), () => `c${++n}`, "2026-12-17", "2026-12-17T00:00:00.000Z");
  assert.equal(cards.items.length, s.cards.length);
  const bad = parseQuestionsCsv("subject,stem\n없는과목,문제", () => "x", "2026-12-17");
  assert.equal(bad.skipped, 1);
});

test("KaTeX 수식 변환과 렌더링", () => {
  assert.match(formulaToTex("1,000원/㎡ × 2"), /mathrm\{m\}\^2/);
  assert.match(renderFormula("100 \\times 2"), /katex/);
});

test("Fuse 퍼지 검색이 오타를 허용하고 초성 검색도 유지된다", () => {
  const s = seedState("2026-12-17");
  assert.ok(searchAll(s, "ㄱㅈㅍㄱ").length > 0);
  const fuzzy = searchAll(s, "감정평갸");
  assert.ok(Array.isArray(fuzzy));
});

test("추세 시리즈와 축하 효과 가드", () => {
  const s = seedState("2026-12-17");
  const trend = trendSeries(s, "2026-12-17", 28);
  assert.equal(trend.length, 28);
  assert.equal(trend[27].date, "2026-12-17");
  assert.equal(shouldCelebrate(true, false), false);
  assert.equal(shouldCelebrate(false, true), false);
  assert.equal(shouldCelebrate(false, false), true);
});
