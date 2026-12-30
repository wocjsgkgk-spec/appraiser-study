import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeSyncDownload, toSyncState } from "../src/lib/batch63.ts";
import { markdownBlocks } from "../src/lib/markdown.ts";
import { trendSeries } from "../src/lib/exam.ts";
import { ENGLISH_PRESETS } from "../src/lib/englishPresets.ts";

const baseState = (over = {}) => ({
  questions: [], essays: [], attempts: [], wrongNotes: [], answers: [],
  cards: [], statutes: [], usage: [], completions: {}, missionCompletions: {},
  mockExams: [], essayMocks: [], calcAttempts: [], clozeAttempts: [],
  studyLogs: [], quickNotes: [], planChecks: {}, packFingerprints: {},
  ...over,
});

test("배치 68 P0: 동기화 병합이 삭제를 되살리지 않는다", () => {
  const card = { id: "c1", reviews: 1 };
  const base = baseState({ cards: [card], completions: { "2026-12-30": ["q1"] } });
  const local = baseState({ cards: [], completions: {} }); // 로컬에서 삭제·해제
  const remote = baseState({ cards: [card], completions: { "2026-12-30": ["q1"] } });
  const merged = mergeSyncDownload(local, remote, base);
  assert.equal(merged.cards.length, 0);
  assert.deepEqual(merged.completions, {});
  // 편집한 쪽은 삭제보다 우선한다
  const edited = baseState({ cards: [{ id: "c1", reviews: 5 }] });
  const merged2 = mergeSyncDownload(edited, baseState({ cards: [] }), base);
  assert.equal(merged2.cards[0].reviews, 5);
});

test("배치 68: 지문 없는 팩 항목은 동기화 업로드에 본문째 포함", () => {
  const q = { id: "g1", source: "official", subject: "민법", stem: "s", choices: [], bookmarked: false };
  const sync = toSyncState(baseState({ questions: [q], packFingerprints: {} }));
  assert.equal(sync.questions.length, 1);
});

test("배치 68: 마크다운 표 토큰을 버리지 않는다", () => {
  const blocks = markdownBlocks("| 구분 | 값 |\n|---|---|\n| 가 | 1 |\n| 나 | 2 |");
  const table = blocks.find((b) => b.kind === "table");
  assert.deepEqual(table.header, ["구분", "값"]);
  assert.deepEqual(table.rows, [["가", "1"], ["나", "2"]]);
});

test("배치 68: 추세 정답률에 관련 자격 풀이가 섞이지 않는다", () => {
  const today = "2026-12-30";
  const state = baseState({
    questions: [{ id: "r1", source: "related" }],
    attempts: [{ id: "a1", questionId: "r1", subject: "민법", correct: true, at: "2026-12-30T03:00:00.000Z" }],
  });
  const series = trendSeries(state, today, 1);
  assert.equal(series[0].attempts, 0);
  assert.equal(series[0].accuracy, null);
});

test("배치 68 데이터: 보강 필요 0(배치 69 청산)·실질 2,245·색인 62건(배치 69 중복 정리)", () => {
  const d1 = JSON.parse(readFileSync(new URL("../public/data/gichul1.json", import.meta.url), "utf8"));
  const memo = d1.questions.filter((q) => q.explanation?.includes("직접 작성 해설 메모"));
  const thin = memo.filter((q) => q.explanation.includes("관련 문항입니다. 법령 탭 조문 원문에서 요건을 확인") || q.explanation.includes("요건을 확인하고 각 보기와 대조하세요"));
  assert.equal(memo.length, 2245);
  assert.equal(thin.length, 0);
  assert.equal(memo.length - thin.length, 2245);
  const idx = JSON.parse(readFileSync(new URL("../public/data/gichul-index.json", import.meta.url), "utf8"));
  assert.equal(idx.items.length, 62);
  assert.ok(idx.items.some((i) => i.year === 2023 && i.board === "gichul" && i.seq === "5211789"));
});

test("배치 68: 영어 프리셋 분리 모듈", () => {
  assert.equal(ENGLISH_PRESETS.find((p) => p.test === "TOEIC").target, 700);
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.ok(!stats.includes('from "@/lib/publicData"'));
});
