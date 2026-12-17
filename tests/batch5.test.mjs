import assert from "node:assert/strict";
import test from "node:test";
import { englishStatus, weeklyBalance } from "../src/lib/planner.ts";
import { seedState } from "../src/lib/seed.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";

test("주간 균형: 1차만 많으면 2차 권고", () => {
  const s = seedState("2026-12-17");
  s.attempts = Array.from({ length: 70 }, (_, i) => ({ id: `a${i}`, questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-17T09:00:00" }));
  s.answers = [];
  const b = weeklyBalance(s, "2026-12-17");
  assert.equal(b.firstRate, 100);
  assert.match(b.recommendation, /2차/);
});

test("영어 성적 상태와 백업 정규화", () => {
  const s = seedState("2026-12-17");
  assert.match(englishStatus(s, "2026-12-17"), /등록되지/);
  s.englishScore = { test: "TOEIC", score: 700, target: 750, expiresAt: "2027-01-01" };
  assert.match(englishStatus(s, "2026-12-17"), /50점 부족/);
  const raw = JSON.parse(exportState(s));
  raw.studyGoals = { weeklyFirst: 0, weeklySecond: 3.7, dailyMinutes: -5 };
  raw.englishScore.expiresAt = "깨짐";
  const parsed = parseImportedState(JSON.stringify(raw));
  assert.equal(parsed.studyGoals.weeklyFirst, 1);
  assert.equal(parsed.studyGoals.weeklySecond, 3);
  assert.equal(parsed.studyGoals.dailyMinutes, 0);
  assert.equal(parsed.englishScore.expiresAt, undefined);
});
