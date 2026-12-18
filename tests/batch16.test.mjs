import test from "node:test";
import assert from "node:assert/strict";
import { EXAM_PRESET_2027, leechCards, outlineScaffold, syncAgeDays, syncStale, throttleCheck, throttleFail } from "../src/lib/ops.ts";
import { dataQuality } from "../src/lib/review.ts";

test("2027 사전공고 일정 프리셋", () => {
  assert.equal(EXAM_PRESET_2027.first, "2027-04-03");
  assert.equal(EXAM_PRESET_2027.second, "2027-07-03");
  assert.match(EXAM_PRESET_2027.note, /최종/);
});

test("로그인 시도 제한: 5회 실패 시 차단, 시간 지나면 해제", () => {
  let e; const t0 = 1_000_000;
  for (let i = 0; i < 5; i++) e = throttleFail(e, t0 + i * 1000);
  assert.equal(throttleCheck(e, t0 + 5000).blocked, true);
  assert.ok(throttleCheck(e, t0 + 5000).retryAfterSec > 0);
  assert.equal(throttleCheck(e, t0 + 11 * 60 * 1000).blocked, false);
  const old = throttleFail({ fails: 4, firstAt: t0, blockedUntil: 0 }, t0 + 11 * 60 * 1000);
  assert.equal(old.fails, 1);
});

test("자주 잊는 카드 선별", () => {
  const cards = [
    { id: "a", front: "가", reviews: 9, fsrs: { lapses: 5 } },
    { id: "b", front: "나", reviews: 2, fsrs: { lapses: 1 } },
    { id: "c", front: "다", reviews: 6, lastRating: "unknown" },
  ];
  assert.deepEqual(leechCards(cards).map((c) => c.id), ["a", "c"]);
});

test("동기화 오래됨 판정과 데이터 점검 경고", () => {
  const base = { version:1, questions:[], attempts:[], wrongNotes:[], essays:[], answers:[], cards:[], statutes:[], usage:[], completions:{}, lastSyncAt: "2026-12-01T09:00:00" };
  assert.equal(syncAgeDays(base, "2026-12-18"), 17);
  assert.equal(syncStale(base, "2026-12-18"), true);
  assert.equal(syncAgeDays({ ...base, lastSyncAt: undefined }, "2026-12-18"), null);
  assert.match(dataQuality(base, "2026-12-18").map(i=>i.title).join(" "), /동기화/);
});

test("논술 목차 틀: 법령 근거 먼저, 키워드 포함", () => {
  const out = outlineScaffold("보상 평가", [
    { id: "1", name: "구성", maxScore: 10, axis: "ai", keywords: ["논리"] },
    { id: "2", name: "요건 검토", maxScore: 20, axis: "law", keywords: ["공익사업"], legalBasis: "토지보상법" },
  ]);
  assert.ok(out.indexOf("요건 검토") < out.indexOf("구성"));
  assert.match(out, /토지보상법/); assert.match(out, /결론/);
});
