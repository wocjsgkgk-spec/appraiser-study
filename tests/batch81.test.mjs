import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * 배치 81 회귀 고정.
 * - 복원 초안 실패 보고, 고아 자필 안내, 백업 크기·누락 초안 경고
 * - CSV 파일 내 중복, 모의 초안 다중 탭 가드
 * - IDB 비문자열 손상 분류, 저장 직렬화기 경화, 툼스톤 합집합 상한
 * - UI: 표 스크롤 일반화, 자필 마커 히트 40px, 법령 고정 바 틈
 */

const b81 = await import("../src/lib/batch81.ts");
const idb = await import("../src/lib/idbStore.ts");
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("배치 81: IDB 값이 문자열이 아니면 손상(error)으로 분류한다", () => {
  assert.deepEqual(b81.classifyStoredValue(null), { status: "empty" });
  assert.deepEqual(b81.classifyStoredValue(""), { status: "empty" });
  assert.deepEqual(b81.classifyStoredValue("{}"), { status: "value", raw: "{}" });
  assert.deepEqual(b81.classifyStoredValue({ a: 1 }), { status: "error" });
  assert.deepEqual(b81.classifyStoredValue(42), { status: "error" });
  const src = read("src/lib/idbStore.ts");
  assert.match(src, /classifyStoredValue\(value\)/);
});

test("배치 81: 저장 직렬화기는 콜백이 던져도 후속 저장을 막지 않는다", async () => {
  const seen = [];
  const save = idb.createSaveSerializer(
    async (json) => { seen.push(json); return true; },
    () => { throw new Error("fail cb"); },
    () => { throw new Error("ok cb"); },
    1000,
  );
  save("a");
  await new Promise((r) => setTimeout(r, 20));
  save("b");
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(seen, ["a", "b"]);
});

test("배치 81: 저장 직렬화기는 매달린 쓰기를 타임아웃으로 실패 처리한다", async () => {
  let failed = null;
  const save = idb.createSaveSerializer(
    () => new Promise(() => {}),
    (json) => { failed = json; },
    () => {},
    30,
  );
  save("x");
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(failed, "x");
});

test("배치 81: 고아 자필 원본은 새 상태에 없는 문항만 고른다", () => {
  assert.deepEqual(
    b81.orphanHandwrittenIds([{ essayId: "a" }, { essayId: "b" }], ["a"]),
    ["b"],
  );
  assert.deepEqual(b81.orphanHandwrittenIds([], ["a"]), []);
});

test("배치 81: CSV 파일 안 중복 행은 한 번만 들어간다", () => {
  const items = [{ k: "1" }, { k: "1" }, { k: "2" }, { k: "3" }];
  assert.deepEqual(
    b81.dedupeWithinFile(items, (i) => i.k, ["3"]).map((i) => i.k),
    ["1", "2"],
  );
});

test("배치 81: 백업 크기 경고와 누락 초안 보고", () => {
  assert.equal(b81.backupSizeWarning(1024), "");
  assert.match(b81.backupSizeWarning(17 * 1024 * 1024), /가까워지고/);
  assert.match(b81.backupSizeWarning(21 * 1024 * 1024), /되돌릴 수 없습니다/);
  const drafts = { a: "x".repeat(8_000_001), b: "ok", c: null };
  assert.deepEqual(b81.omittedDraftKeys(drafts, ["a", "b", "c"]), ["a"]);
});

test("배치 81: 다른 탭의 더 새로운 모의 초안은 지우지 않는다", () => {
  assert.equal(b81.shouldClearDraft("2026-12-31T10:00:00Z", "2026-12-31T09:00:00Z"), false);
  assert.equal(b81.shouldClearDraft("2026-12-31T09:00:00Z", "2026-12-31T10:00:00Z"), true);
  assert.equal(b81.shouldClearDraft(null, "2026-12-31T10:00:00Z"), true);
  assert.equal(b81.shouldClearDraft("2026-12-31T10:00:00Z", null), false);
  const stats = read("src/components/StatsTab.tsx");
  assert.match(stats, /parseFirstMockDraft\(localStorage\.getItem\(FIRST_MOCK_DRAFT_KEY\)\)/);
  assert.match(stats, /shouldClearDraft/);
});

test("배치 81: 툼스톤 합집합 상한에서 양쪽 최신분이 남는다", () => {
  const remote = Array.from({ length: 5000 }, (_, i) => `r-${i}`);
  const local = Array.from({ length: 5000 }, (_, i) => `l-${i}`);
  const merged = b81.mergeTombstones(remote, local, 5000);
  assert.equal(merged.length, 5000);
  assert.ok(merged.includes("r-4999"));
  assert.ok(merged.includes("l-4999"));
  assert.deepEqual(b81.mergeTombstones(["a"], ["b", "a"], 5000), ["a", "b"]);
});

test("배치 81: 복원 초안 실패와 고아 자필을 안내한다", () => {
  const backup = read("src/components/BackupTab.tsx");
  assert.match(backup, /failedRestoreDrafts/);
  assert.match(backup, /orphanHandwrittenIds/);
  assert.match(backup, /backupSizeWarning\(blob\.size\)/);
  assert.match(backup, /dedupeWithinFile/);
});

test("배치 81 UI: 표 스크롤·마커 히트·고정 바 틈 CSS", () => {
  const css = read("src/app/globals.css");
  assert.match(css, /\.card table:not\(\.quiz-stats-table\)\{[^}]*overflow-x:auto/);
  assert.match(css, /\.hw-marker::after\{[^}]*inset:-7px/);
  assert.match(css, /\.law-search-sticky\{top:66px\}/);
});
