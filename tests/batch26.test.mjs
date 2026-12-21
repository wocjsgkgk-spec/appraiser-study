import assert from "node:assert/strict";
import test from "node:test";
import { densityLabel, nextDensity, normalizeDensity, studyBadges, toastMessage, weeklyReportMarkdown } from "../src/lib/batch26.ts";
import { seedState } from "../src/lib/seed.ts";

test("밀도: 정규화와 전환", () => {
  assert.equal(normalizeDensity("compact"), "compact");
  assert.equal(normalizeDensity("x"), "comfortable");
  assert.equal(nextDensity("comfortable"), "compact");
  assert.equal(densityLabel("compact"), "촘촘히");
});

test("배지: 기록 없으면 단정하지 않고 진행률 표시", () => {
  const s = seedState("2026-12-21");
  const badges = studyBadges(s, "2026-12-21");
  assert.equal(badges.length, 6);
  assert.ok(badges.every((b) => b.progress.length > 0));
});

test("배지: 1차·2차 병행하면 균형 배지", () => {
  const s = seedState("2026-12-21");
  s.attempts = Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, questionId: "q", subject: "민법", selected: 0, correct: i % 2 === 0, at: "2026-12-21" }));
  s.answers = [1, 2].map((i) => ({ id: `e${i}`, essayId: "x", text: "답안", createdAt: "2026-12-21" }));
  const badges = studyBadges(s, "2026-12-21");
  assert.equal(badges.find((b) => b.id === "balance").earned, true);
});

test("주간 리포트: 1차·2차와 초안 원칙 포함", () => {
  const s = seedState("2026-12-21");
  const md = weeklyReportMarkdown(s, "2026-12-21");
  assert.match(md, /1차:/);
  assert.match(md, /2차:/);
  assert.match(md, /초안으로만/);
});

test("토스트 문구", () => {
  assert.match(toastMessage("queue-done"), /오늘 큐/);
  assert.match(toastMessage("report"), /복사/);
});
