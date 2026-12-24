import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const d2 = JSON.parse(readFileSync("public/data/gichul2.json", "utf8"));

test("배치 56: 1차 2014~2026 전 연도 2,520문항, 2차 156문항", () => {
  assert.equal(d1.questions.length, 2520);
  assert.equal(d2.essays.length, 156);
  for (let y = 2014; y <= 2026; y++) {
    assert.equal(d1.questions.filter((q) => q.year === y).length, y <= 2015 ? 160 : 200, `${y} 1차`);
    assert.equal(d2.essays.filter((e) => e.year === y).length, 12, `${y} 2차`);
  }
  assert.equal(new Set(d1.questions.map((q) => q.id)).size, 2520);
  assert.equal(new Set(d2.essays.map((e) => e.id)).size, 156);
});

test("배치 56: 2021·2022 문항 정답·보기 유효성", () => {
  const added = d1.questions.filter((q) => q.year === 2021 || q.year === 2022);
  assert.equal(added.length, 400);
  for (const q of added) {
    assert.equal(q.choices.length, 5, q.id);
    assert.ok(q.stem.length > 5 && q.choices.every((c) => c.trim().length > 0), q.id);
    assert.ok(q.acceptedAnswers.length >= 1 && q.acceptedAnswers.every((a) => a >= 0 && a <= 4), q.id);
    assert.ok(q.sourceMemo.includes("공공누리"), q.id);
  }
  const multi = added.filter((q) => q.acceptedAnswers.length > 1);
  assert.equal(multi.length, 3);
  assert.equal(multi.filter((q) => q.acceptedAnswers.length === 5).length, 2);
});

test("배치 56: 해설 메모·예시 목차는 공식 아님 표시", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.ok(memo.length >= 396);
  assert.ok(memo.every((q) => q.explanation.includes("공식 해설 아님")));
  assert.ok(d2.essays.every((e) => (e.modelAnswer ?? "").includes("공식 모범답안·채점기준 아님")));
});
