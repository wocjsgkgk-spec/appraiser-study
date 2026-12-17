import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { normalizeFocusGoal, focusGoalKey, focusHeadline } from "../src/lib/focusGoal.ts";

test("오늘 한 줄 목표 정규화와 키", () => {
  assert.equal(normalizeFocusGoal("  민법   오답 20개 "), "민법 오답 20개");
  assert.equal(normalizeFocusGoal(42), "");
  assert.equal(focusGoalKey("2026-12-17"), "appraiser-focus-goal-2026-12-17");
});

test("집중 헤드라인 상태별 문구", () => {
  assert.match(focusHeadline(0, 0), /비어/);
  assert.match(focusHeadline(3, 3), /모두 마쳤/);
  assert.match(focusHeadline(1, 4), /3개만 더/);
});

test("디자인 재변경: 사이드바·플로팅 독·히어로 존재", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /study-hero/);
  assert.match(css, /min-width:1024px/);
  assert.match(css, /floating dock|플로팅 독/);
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /study-hero/);
  assert.match(page, /오늘 한 줄 목표/);
});
