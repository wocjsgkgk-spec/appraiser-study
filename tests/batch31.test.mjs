import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  clampNumber, dockScrollLeft, foreignSaveAction, isForeignSavePing,
  parseSavePing, serializeSavePing,
} from "../src/lib/batch31.ts";
import { parseImportedState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

const TODAY = "2026-12-22";

test("다중 탭 저장 신호: 자기 탭·이미 본 신호·앱 열기 전 신호는 무시한다", () => {
  const baseline = 1_000_000;
  const foreign = serializeSavePing({ tabId: "tab-b", at: baseline + 5000 });
  assert.equal(isForeignSavePing(foreign, "tab-a", null, baseline), true);
  // 자기 탭 신호
  assert.equal(
    isForeignSavePing(serializeSavePing({ tabId: "tab-a", at: baseline + 5000 }), "tab-a", null, baseline),
    false,
  );
  // 이미 본 신호는 다시 처리하지 않는다
  assert.equal(isForeignSavePing(foreign, "tab-a", foreign, baseline), false);
  // 앱을 열기 전 신호는 초기 로드에 이미 반영돼 있다
  assert.equal(
    isForeignSavePing(serializeSavePing({ tabId: "tab-b", at: baseline - 1 }), "tab-a", null, baseline),
    false,
  );
  // 깨진 신호
  assert.equal(isForeignSavePing("not json", "tab-a", null, baseline), false);
  assert.equal(isForeignSavePing(null, "tab-a", null, baseline), false);
  assert.equal(parseSavePing('{"tabId":1,"at":2}'), null);
  assert.deepEqual(parseSavePing(foreign), { tabId: "tab-b", at: baseline + 5000 });
});

test("다중 탭: 입력 중이면 배너, 아니면 자동 재로딩", () => {
  assert.equal(foreignSaveAction(true), "banner");
  assert.equal(foreignSaveAction(false), "reload");
});

test("모바일 독 스크롤: 활성 탭이 가운데 오고 범위를 넘지 않는다", () => {
  // 법령 탭(활성 위치 338, 너비 62, 독 너비 368, 전체 606) 실측값
  assert.equal(dockScrollLeft(368, 606, 338, 62), 185);
  // 첫 탭은 0, 마지막 탭은 최대 스크롤
  assert.equal(dockScrollLeft(368, 606, 8, 62), 0);
  assert.equal(dockScrollLeft(368, 606, 536, 62), 238);
  // 스크롤이 필요 없으면 0
  assert.equal(dockScrollLeft(800, 606, 338, 62), 0);
});

test("수치 범위: 깨진 값은 기본값, 범위 밖은 자른다", () => {
  assert.equal(clampNumber(-5, 0.01, 36500, 1), 0.01);
  assert.equal(clampNumber(1e12, 1, 3650, 1), 3650);
  assert.equal(clampNumber(Number.NaN, 1, 10, 5), 5);
  assert.equal(clampNumber("9", 1, 10, 5), 5);
  assert.equal(clampNumber(7, 1, 10, 5), 7);
});

function backupWith(patch) {
  return JSON.stringify({ ...seedState(TODAY), ...patch });
}

test("백업 정규화: FSRS 범위 밖·비현실적 큰 값·깨진 사용량 시각을 바로잡는다", () => {
  const base = seedState(TODAY);
  const parsed = parseImportedState(backupWith({
    cards: [{
      ...base.cards[0], intervalDays: 1e9, reviews: 1e9,
      fsrs: { stability: -3, difficulty: 99, state: 2, lapses: 1e9 },
    }],
    essays: [{
      ...base.essays[0],
      rubric: [{ id: "r1", name: "쟁점", maxScore: 1e9, axis: "law", keywords: ["가".repeat(500)] }],
    }],
    usage: [
      { id: "u1", at: "깨진시각", provider: "x", tokensIn: 10, tokensOut: 10 },
      { id: "u2", at: `${TODAY}T09:00:00`, provider: "x", tokensIn: 1e12, tokensOut: -5 },
    ],
    studyGoals: { weeklyFirst: 1e9, weeklySecond: 1e9, dailyMinutes: 1e9 },
    englishScore: { test: "TOEIC", score: 1e9, target: 700, expiresAt: "2028-01-01" },
    statutes: [{ ...base.statutes[0], checkedAt: "어제", promulgatedAt: "2026-13-01" }],
  }));
  assert.equal(parsed.cards[0].intervalDays, 3650);
  assert.equal(parsed.cards[0].reviews, 100000);
  assert.equal(parsed.cards[0].fsrs.stability, 0.01);
  assert.equal(parsed.cards[0].fsrs.difficulty, 10);
  assert.equal(parsed.essays[0].rubric[0].maxScore, 1000);
  assert.equal(parsed.essays[0].rubric[0].keywords[0].length, 100);
  assert.equal(parsed.usage.length, 1);
  assert.equal(parsed.usage[0].tokensIn, 10000000);
  assert.equal(parsed.usage[0].tokensOut, 0);
  assert.deepEqual(parsed.studyGoals, { weeklyFirst: 10000, weeklySecond: 1000, dailyMinutes: 1440 });
  assert.equal(parsed.englishScore.score, 10000);
  assert.equal(parsed.statutes[0].checkedAt, "");
  assert.equal(parsed.statutes[0].promulgatedAt, "");
});

test("화면: 다중 탭 배너·독 스크롤·모의 초안 확인·히어로 슬림, 첫 화면 카드 추가 없음", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /다른 탭에서 학습 기록이 저장됐습니다/);
  assert.match(page, /dockScrollLeft/);
  assert.match(page, /SAVE_PING_KEY/);
  assert.ok(!page.includes("publicData"), "첫 화면에 공개 자료 카드를 쌓지 않는다");
  const essayMock = readFileSync(new URL("../src/components/EssayMock.tsx", import.meta.url), "utf8");
  assert.match(essayMock, /새로 시작하면 그 답안은 지워집니다/);
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.match(stats, /새로 시작하면 그 답안은 지워집니다/);
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /배치 31: 히어로 슬림화/);
  assert.match(css, /cockpit-strip\{grid-template-columns:repeat\(4/);
});
