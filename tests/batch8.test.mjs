import { test } from "node:test";
import assert from "node:assert/strict";
import { readiness } from "../src/lib/readiness.ts";

const base = { version: 1, questions: [], attempts: [], wrongNotes: [], essays: [], answers: [], cards: [], statutes: [], usage: [], completions: {} };
const att = (subject, correct) => ({ id: Math.random().toString(), questionId: "q", subject, selected: 0, correct, at: "2026-12-17T00:00:00.000Z" });
const ans = (total, maxTotal) => ({ id: Math.random().toString(), essayId: "e", text: "답안", createdAt: "2026-12-17T00:00:00.000Z", grade: { total, maxTotal, items: [{ rubricId: "r", name: "조문", axis: "law", score: total, maxScore: maxTotal, reason: "", missingKeywords: [] }], annotations: [], summary: "", provider: "rule-based", referenceOnly: true, gradedAt: "2026-12-17T00:00:00.000Z" } });

test("준비도: 기록이 없으면 null과 안내", () => {
  const r = readiness(base);
  assert.equal(r.score, null);
  assert.match(r.recommendation, /쌓이면/);
});

test("준비도: 1차만 있으면 2차 권고", () => {
  const r = readiness({ ...base, attempts: [att("민법", true), att("민법", false)] });
  assert.ok(r.firstScore !== null);
  assert.equal(r.secondScore, null);
  assert.match(r.recommendation, /2차/);
});

test("준비도: 균형 점수와 약한 과목", () => {
  const attempts = ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"].flatMap((s) => [att(s, true), att(s, s !== "회계학")]);
  const answers = Array.from({ length: 5 }, () => ans(80, 100));
  const r = readiness({ ...base, attempts, answers });
  assert.equal(r.weakestSubject, "회계학");
  assert.ok(r.score >= 70 && r.score <= 90);
  assert.match(r.sampleNote, /합격 예측이 아닙니다/);
});
