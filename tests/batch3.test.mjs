import assert from "node:assert/strict";
import test from "node:test";
import { activityHeatmap, dailyActivityCounts, studyStreak } from "../src/lib/exam.ts";
import { seedState } from "../src/lib/seed.ts";

function stateWithActivity() {
  const s = seedState("2026-12-17");
  s.attempts = [
    { id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-17T09:00:00" },
    { id: "a2", questionId: "q", subject: "민법", selected: 1, correct: false, at: "2026-12-16T09:00:00" },
    { id: "a3", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-15T09:00:00" },
    { id: "a4", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-13T09:00:00" },
  ];
  s.completions = { "2026-12-16": ["t1", "t2"] };
  return s;
}

test("학습 연속일: 오늘부터 이어지고 빈 날에서 끊긴다", () => {
  assert.equal(studyStreak(stateWithActivity(), "2026-12-17"), 3);
  const s = stateWithActivity();
  s.attempts = s.attempts.filter((a) => !a.at.startsWith("2026-12-17"));
  s.answers = [];
  assert.equal(studyStreak(s, "2026-12-17"), 2); // 오늘 비어도 어제 기준 유지
  const empty = seedState("2026-12-17");
  empty.attempts = []; empty.answers = []; empty.completions = {};
  assert.equal(studyStreak(empty, "2026-12-17"), 0);
});

test("활동 히트맵: 12주 84칸, 건수와 단계", () => {
  const cells = activityHeatmap(stateWithActivity(), "2026-12-17", 12);
  assert.equal(cells.length, 84);
  assert.equal(cells[cells.length - 1].date, "2026-12-17");
  const dec16 = cells.find((c) => c.date === "2026-12-16");
  assert.equal(dec16.count, 3); // 풀이 1 + 큐 완료 2
  assert.equal(dec16.level, 2);
  assert.equal(dailyActivityCounts(stateWithActivity()).get("2026-12-13"), 1);
});

import { isChoseongQuery, matchesQuery, searchAll } from "../src/lib/search.ts";
import { revisionParts, revisionStats } from "../src/lib/revision.ts";

test("초성 검색: ㄱㅈㅍㄱ로 감정평가 찾기", () => {
  assert.equal(isChoseongQuery("ㄱㅈㅍㄱ"), true);
  assert.equal(isChoseongQuery("감정"), false);
  assert.equal(matchesQuery("감정평가 및 보상법규", "ㄱㅈㅍㄱ"), true);
  assert.equal(matchesQuery("감정평가", "보상"), false);
  assert.equal(matchesQuery("민법 총칙", "민법"), true);
  const hits = searchAll(seedState("2026-12-17"), "ㄱㅈㅍㄱ");
  assert.ok(hits.length > 0);
});

test("답안 개정 비교: 추가·삭제 표시와 자수", () => {
  const parts = revisionParts("감정평가는 공정해야 한다.", "감정평가는 공정하고 객관적이어야 한다.");
  assert.ok(parts.some((p) => p.kind === "added"));
  const stats = revisionStats("가나다", "가나다라마");
  assert.equal(stats.addedChars, 2);
  assert.equal(stats.removedChars, 0);
});
