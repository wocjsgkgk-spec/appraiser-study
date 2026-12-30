import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canUseSyncBaseSnapshot,
  parseSnapshotSlots,
  parseTabWorkState,
  pushSnapshotSlot,
} from "../src/lib/batch72.ts";
import { mergeSyncDownload } from "../src/lib/batch63.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("탭 상태 파싱: 손상·과대값은 안전한 기본값으로", () => {
  assert.deepEqual(parseTabWorkState(null), {});
  assert.deepEqual(parseTabWorkState("{깨짐"), {});
  const parsed = parseTabWorkState(JSON.stringify({
    quiz: { mode: "wrong", unitFilter: "x".repeat(500), index: -3, questionId: 42 },
    cards: { listQuery: "민법", listKind: "", index: 2.9 },
    law: { statuteFilter: "제1조", openGroups: ["감정평가법", 7] },
  }));
  assert.equal(parsed.quiz.mode, "wrong");
  assert.equal(parsed.quiz.unitFilter.length, 200);
  assert.equal(parsed.quiz.index, 0);
  assert.equal(parsed.quiz.questionId, null);
  assert.equal(parsed.cards.listKind, "전체");
  assert.equal(parsed.cards.index, 2);
  assert.deepEqual(parsed.law.openGroups, ["감정평가법"]);
});

test("스냅샷 슬롯: 최신 우선, 상한 5벌, 손상 항목 제거", () => {
  let slots = [];
  for (let i = 1; i <= 7; i++) {
    slots = pushSnapshotSlot(slots, { id: `s${i}`, createdAt: "", label: "교체 전", json: "{}" });
  }
  assert.equal(slots.length, 5);
  assert.equal(slots[0].id, "s7");
  assert.equal(slots.at(-1).id, "s3");
  const parsed = parseSnapshotSlots(JSON.stringify([
    { id: "a", json: "{}" }, { id: "b" }, "x", { id: "c", json: "" },
  ]));
  assert.deepEqual(parsed.map((s) => s.id), ["a"]);
  assert.deepEqual(parseSnapshotSlots("깨짐"), []);
});

test("동기화 기준 스냅샷은 시각이 정확히 맞을 때만 공통 조상", () => {
  assert.equal(canUseSyncBaseSnapshot("2026-12-30T00:00:00Z", "2026-12-30T00:00:00Z"), true);
  assert.equal(canUseSyncBaseSnapshot("2026-12-30T00:00:00Z", "2026-12-29T00:00:00Z"), false);
  assert.equal(canUseSyncBaseSnapshot(null, "2026-12-30T00:00:00Z"), false);
  assert.equal(canUseSyncBaseSnapshot("2026-12-30T00:00:00Z", null), false);
});

function baseState(over = {}) {
  return {
    questions: [], essays: [], attempts: [], wrongNotes: [], answers: [],
    cards: [], statutes: [], usage: [], completions: [], missionCompletions: [],
    mockExams: [], essayMocks: [], calcAttempts: [], clozeAttempts: [],
    studyLogs: [], quickNotes: [], planChecks: [], packFingerprints: {},
    ...over,
  };
}
const card = (id, front) => ({
  id, front, back: "뒷면", kind: "용어 정의", createdAt: "2026-12-01",
  dueDate: "2026-12-30", reviews: 0,
});

test("기준 스냅샷 3방향 병합: 한쪽 삭제는 전파되고 편집은 남는다", () => {
  const ancestor = baseState({ cards: [card("a", "A"), card("b", "B")] });
  // 로컬은 a 삭제, 서버는 그대로 → a는 되살아나지 않는다.
  const local = baseState({ cards: [card("b", "B")] });
  const remote = baseState({ cards: [card("a", "A"), card("b", "B")] });
  const merged = mergeSyncDownload(local, remote, ancestor);
  assert.deepEqual(merged.cards.map((c) => c.id), ["b"]);
  // 서버가 a 삭제, 로컬은 그대로 → a 삭제 전파.
  const merged2 = mergeSyncDownload(remote, local, ancestor);
  assert.deepEqual(merged2.cards.map((c) => c.id), ["b"]);
});

test("배선: 탭 복원·의도 소비·자필 원본 보관·기준 스냅샷", () => {
  const quiz = read("src/components/QuizTab.tsx");
  assert.match(quiz, /loadTabWorkState\(\)\.quiz/);
  assert.match(quiz, /restoredQuiz\?\.questionId/);
  assert.match(read("src/components/CardsTab.tsx"), /loadTabWorkState\(\)\.cards/);
  assert.match(read("src/components/LawTab.tsx"), /loadTabWorkState\(\)\.law/);
  const page = read("src/app/page.tsx");
  assert.match(page, /setSearchTarget\(null\); setQuizIntent\(null\)/);
  const hw = read("src/components/HandwrittenPanel.tsx");
  assert.match(hw, /saveHandwrittenFiles\(essayId/);
  assert.match(hw, /loadHandwrittenFiles\(essayId\)/);
  assert.match(hw, /deleteHandwrittenFiles\(essayId\)/);
  const backup = read("src/components/BackupTab.tsx");
  assert.match(backup, /canUseSyncBaseSnapshot\(syncBase, baseSnap\.updatedAt\)/);
  assert.match(backup, /json: uploadedJson/);
  assert.match(backup, /json: exportState\(toSyncState\(remote\)\)/);
  assert.match(backup, /migrateLegacySnapshotAtomic/); // 배치 79: 단일 트랜잭션 이전
  // 자필 원본은 백업·동기화 페이로드에 넣지 않는다.
  assert.doesNotMatch(backup, /loadHandwrittenFiles/);
});
