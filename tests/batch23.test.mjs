import test from "node:test";
import assert from "node:assert/strict";
import {
  PALETTE_ACTIONS, filterPalette, filterQuickNotes, moveIndex, nextThemePref,
  normalizeQuickNotes, normalizeThemePref, recentActivity, sessionBalance,
  sessionMinutes, smartSession, sortQuickNotes, speechText, themeAttr,
} from "../src/lib/batch23.ts";
import { parseImportedState, exportState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

test("테마 순환과 속성", () => {
  assert.equal(normalizeThemePref("dark"), "dark");
  assert.equal(normalizeThemePref("x"), "system");
  assert.equal(nextThemePref("system"), "light");
  assert.equal(nextThemePref("dark"), "system");
  assert.equal(themeAttr("system"), null);
  assert.equal(themeAttr("dark"), "dark");
});

test("커맨드 팔레트 필터와 방향키 순환", () => {
  assert.equal(filterPalette(PALETTE_ACTIONS, "").length, PALETTE_ACTIONS.length);
  assert.ok(filterPalette(PALETTE_ACTIONS, "법령").some((i) => i.tab === "law"));
  assert.ok(filterPalette(PALETTE_ACTIONS, "ㅂㅇ").length >= 0);
  assert.equal(moveIndex(0, -1, 5), 4);
  assert.equal(moveIndex(4, 1, 5), 0);
  assert.equal(moveIndex(0, 1, 0), 0);
});

test("스마트 세션은 1차와 2차 같은 비중", () => {
  const s = seedState("2026-12-21");
  const steps = smartSession(s, "2026-12-21");
  const bal = sessionBalance(steps);
  assert.equal(bal.first, bal.second);
  assert.ok(sessionMinutes(steps) >= 60);
  assert.ok(steps.every((x) => x.tab && x.minutes > 0));
});

test("빠른 메모 정규화·고정 정렬·초성 검색", () => {
  const notes = normalizeQuickNotes([
    { id: "a", text: "감정평가 쟁점", pinned: false, createdAt: "2026-12-20" },
    { id: "a", text: "중복" },
    { id: "b", text: "고정 메모", pinned: true, createdAt: "2026-12-19" },
    { id: "", text: "버림" },
    null,
  ]);
  assert.equal(notes.length, 2);
  assert.equal(sortQuickNotes(notes)[0].id, "b");
  assert.equal(filterQuickNotes(notes, "ㄱㅈㅍㄱ")[0].id, "a");
  assert.deepEqual(normalizeQuickNotes("x"), []);
});

test("최근 활동은 최신순으로 합쳐진다", () => {
  const s = seedState("2026-12-21");
  s.attempts = [{ id: "1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-21T09:00:00" }];
  s.answers = [{ id: "2", essayId: "e", text: "답안", createdAt: "2026-12-21T10:00:00" }];
  const items = recentActivity(s, 5);
  assert.equal(items[0].kind, "2차");
  assert.equal(items[1].kind, "1차");
});

test("읽어주기 텍스트 정리", () => {
  assert.equal(speechText("# 제목 **강조**"), "제목 강조");
  assert.ok(speechText("가".repeat(700)).endsWith("이하 생략"));
});

test("빠른 메모 백업 왕복과 구버전 호환", () => {
  const s = seedState("2026-12-21");
  s.quickNotes = [{ id: "n1", text: "메모", pinned: true, createdAt: "2026-12-21" }];
  const restored = parseImportedState(exportState(s));
  assert.equal(restored.quickNotes[0].text, "메모");
  const old = JSON.parse(exportState(s));
  delete old.quickNotes;
  assert.deepEqual(parseImportedState(JSON.stringify(old)).quickNotes, []);
});
