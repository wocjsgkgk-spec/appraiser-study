import test from "node:test";
import assert from "node:assert/strict";
import { markdownBlocks } from "../src/lib/markdown.ts";
import { applyQueueOrder, axisRates, reorderIds, weakRubrics } from "../src/lib/analysis.ts";
import { parseImportedState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

test("마크다운 블록: 제목·목록·인용, HTML은 문자 그대로", () => {
  const blocks = markdownBlocks("## 쟁점\n- 요건\n- 효과\n<script>alert(1)</script>");
  assert.equal(blocks[0].kind, "heading");
  assert.deepEqual(blocks[1].items, ["요건", "효과"]);
  assert.ok(blocks.some((b) => b.text.includes("<script>")));
});
test("큐 순서 조정과 적용", () => {
  assert.deepEqual(reorderIds(["a","b","c"], "c", "a"), ["c","a","b"]);
  assert.deepEqual(reorderIds(["a"], "x", "a"), ["a"]);
  const tasks = [{id:"a"},{id:"b"},{id:"c"}];
  assert.deepEqual(applyQueueOrder(tasks, ["c","a"]).map(t=>t.id), ["c","a","b"]);
});
test("약점 분석: 낮은 득점률 순과 축별 비율", () => {
  const answers = [{ grade: { items: [
    { name: "조문 인용", axis: "law", score: 2, maxScore: 10 },
    { name: "목차 구성", axis: "ai", score: 8, maxScore: 10 },
  ] } }];
  assert.equal(weakRubrics(answers)[0].name, "조문 인용");
  assert.deepEqual(axisRates(answers), { law: 20, ai: 80 });
});
test("queueOrder 백업 정규화: 중복 제거", () => {
  const s = seedState("2026-12-17");
  const parsed = parseImportedState(JSON.stringify({ ...s, queueOrder: ["a","a","b",3] }));
  assert.deepEqual(parsed.queueOrder, ["a","b"]);
});
