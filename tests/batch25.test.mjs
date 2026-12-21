import assert from "node:assert/strict";
import test from "node:test";
import { appQrValue, backupCheckSummary, checkBackupShape, shouldAutoTour, TOUR_STEPS } from "../src/lib/batch25.ts";
import { parseImportedState, exportState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

test("백업 구조 점검: 정상 백업은 건수를 보여준다", () => {
  const state = seedState("2026-12-21");
  const check = checkBackupShape(JSON.parse(exportState(state)));
  assert.equal(check.ok, true);
  assert.match(backupCheckSummary(check), /1차 문제/);
  assert.match(backupCheckSummary(check), /2차 답안/);
});

test("백업 구조 점검: 빠진 목록을 한국어로 알린다", () => {
  const check = checkBackupShape({ questions: [] });
  assert.equal(check.ok, false);
  assert.ok(check.problems.some((p) => p.includes("암기 카드")));
  assert.throws(() => parseImportedState(JSON.stringify({ questions: [] })), /백업 구조 점검 실패/);
});

test("백업 왕복: 점검을 통과한 백업은 그대로 복원된다", () => {
  const state = seedState("2026-12-21");
  const restored = parseImportedState(exportState(state));
  assert.equal(restored.questions.length, state.questions.length);
  assert.equal(restored.cards.length, state.cards.length);
});

test("QR 값: https 주소만 담고 경로는 버린다", () => {
  assert.equal(appQrValue("https://appraiser-study-snowy.vercel.app"), "https://appraiser-study-snowy.vercel.app/");
  assert.equal(appQrValue("http://example.com"), "");
  assert.equal(appQrValue("not a url"), "");
});

test("안내 투어: 단계와 자동 실행 조건", () => {
  assert.equal(TOUR_STEPS.length, 3);
  assert.equal(shouldAutoTour(null, false), true);
  assert.equal(shouldAutoTour("1", false), false);
  assert.equal(shouldAutoTour(null, true), false);
});
