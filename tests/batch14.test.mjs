import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { formatMinutes, nextUndoneTask, remainingMinutes } from "../src/lib/ux.ts";

const task = (id, done, minutes) => ({ id, done, minutes, title: id, detail: "", tab: "quiz" });

test("다음 할 일: 끝나지 않은 첫 항목, 전부 끝나면 없음", () => {
  assert.equal(nextUndoneTask([task("a", true, 10), task("b", false, 20)])?.id, "b");
  assert.equal(nextUndoneTask([task("a", true, 10)]), undefined);
  assert.equal(nextUndoneTask([]), undefined);
});

test("남은 예상 시간: 미완료만 합산하고 음수는 무시", () => {
  assert.equal(remainingMinutes([task("a", true, 30), task("b", false, 25), task("c", false, -5)]), 25);
  assert.equal(remainingMinutes([]), 0);
});

test("시간 표기: 분·시간·혼합", () => {
  assert.equal(formatMinutes(0), "0분");
  assert.equal(formatMinutes(45), "45분");
  assert.equal(formatMinutes(60), "1시간");
  assert.equal(formatMinutes(80), "1시간 20분");
});

test("레이아웃 회귀: 히어로가 통계보다 먼저, D-day 카드는 큐 아래, 모바일 짧은 라벨", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.ok(page.indexOf("study-hero") < page.indexOf("cockpit-strip"));
  assert.ok(page.indexOf("오늘 큐") < page.indexOf("<ScheduleCard"));
  assert.ok(page.indexOf("<ScheduleCard") < page.indexOf("통합 검색 (초성 가능"));
  assert.match(page, /tab-label-short/);
  assert.match(css, /@media \(max-width:720px\)[\s\S]*\.tab-label-full\{display:none\}/);
  assert.match(css, /scroll-snap-type:x proximity/);
});
