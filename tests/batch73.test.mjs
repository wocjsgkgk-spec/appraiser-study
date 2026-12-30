import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  dedupeSnapshotSlots,
  decideHandwrittenAccept,
  formatBytes,
  parseFormDraftMap,
  planHandwrittenPrune,
  upsertFormDraft,
} from "../src/lib/batch73.ts";
import { buildBackupEnvelope, DRAFT_BACKUP_KEYS, unwrapBackup } from "../src/lib/batch71.ts";

test("작성 폼 초안: 파싱 상한·빈 폼 삭제·편집 대상 유지", () => {
  const map = upsertFormDraft({}, "quiz", { stem: "지문", choices: ["a"] }, "2026-12-30T00:00:00Z", true, "q1");
  assert.equal(map.quiz.editingId, "q1");
  const parsed = parseFormDraftMap(JSON.stringify({ ...map, bogus: { fields: {} }, card: { fields: { front: "x".repeat(200000) } } }));
  assert.equal(parsed.quiz.fields.stem, "지문");
  assert.equal(parsed.card.fields.front.length, 100000);
  assert.equal(upsertFormDraft(map, "quiz", {}, "t", false).quiz, undefined);
  assert.deepEqual(parseFormDraftMap("{깨짐"), {});
});

test("폼 초안 키가 백업 봉투에 실리고 봉투 여부가 구분된다", () => {
  assert.ok(DRAFT_BACKUP_KEYS.includes("appraiser-form-draft-v1"));
  const env = buildBackupEnvelope(JSON.stringify({ a: 1 }), { "appraiser-form-draft-v1": "{\"quiz\":{}}" }, "2026-12-30");
  const un = unwrapBackup(env);
  assert.equal(un.isEnvelope, true);
  assert.ok(un.drafts["appraiser-form-draft-v1"]);
  assert.equal(unwrapBackup(JSON.stringify({ a: 1 })).isEnvelope, false);
});

test("자필 판정: 해시 우선, 자동 복원은 불일치여도 초안 유지(P0)", () => {
  assert.equal(decideHandwrittenAccept({ expectedHash: "a", actualHash: "a", expectedName: "x.pdf", actualName: "y.pdf" }), "keep");
  assert.equal(decideHandwrittenAccept({ expectedHash: "a", actualHash: "b", expectedName: "x.pdf", actualName: "x.pdf" }), "reset");
  assert.equal(decideHandwrittenAccept({ expectedName: "a.pdf", actualName: "b.pdf", restored: true }), "warn-keep");
  assert.equal(decideHandwrittenAccept({ expectedName: "a.pdf", actualName: "b.pdf", editing: true }), "warn-keep");
  assert.equal(decideHandwrittenAccept({ actualName: "b.pdf" }), "warn-keep");
});

test("자필 용량 예산: 오래된 원본부터 정리, 현재 문항 제외", () => {
  const entries = [
    { essayId: "new", bytes: 400, savedAt: "2026-12-30" },
    { essayId: "old", bytes: 400, savedAt: "2026-12-01" },
    { essayId: "mid", bytes: 400, savedAt: "2026-12-15" },
  ];
  assert.deepEqual(planHandwrittenPrune(entries, 500, "new"), ["old", "mid"]);
  assert.deepEqual(planHandwrittenPrune(entries, 2000, "new"), []);
  assert.equal(formatBytes(1536), "1.5 KB");
});

test("스냅샷 슬롯 중복 제거: 같은 본문은 최신 1벌", () => {
  const slots = [{ id: "2", json: "same" }, { id: "1", json: "same" }, { id: "0", json: "old" }];
  assert.deepEqual(dedupeSnapshotSlots(slots).map((s) => s.id), ["2", "0"]);
});

test("배선: 폼 4종 초안·스냅샷 초안·자필 실패 안내·계획표 컨테이너", () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  assert.match(read("src/components/QuizTab.tsx"), /loadFormDraft\("quiz"\)/);
  assert.match(read("src/components/CardsTab.tsx"), /loadFormDraft\("card"\)/);
  assert.match(read("src/components/LawTab.tsx"), /loadFormDraft\("law"\)/);
  assert.match(read("src/components/EssayTab.tsx"), /loadFormDraft\("essay"\)/);
  const backup = read("src/components/BackupTab.tsx");
  assert.match(backup, /buildBackupEnvelope\(exportState\(source\), collectDrafts\(\)/);
  assert.match(backup, /unwrapped\.isEnvelope/);
  assert.match(backup, /자필 원본 일괄 삭제/);
  const hw = read("src/components/HandwrittenPanel.tsx");
  assert.match(hw, /decideHandwrittenAccept/);
  assert.match(hw, /원본을 이 기기에 보관하지 못했습니다/);
  assert.match(hw, /planHandwrittenPrune/);
  assert.match(read("src/app/globals.css"), /@container \(max-width:560px\)/);
});
