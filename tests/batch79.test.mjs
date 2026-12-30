import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * 배치 79 구현 A(데이터 안전) 회귀 고정.
 * - 스냅샷 슬롯 원자성: 손상·오류를 빈 슬롯으로 오인해 덮지 않는다.
 * - 팩 카드 안정 ID: 인덱스 ID에서 앞면 해시로, 진행 보존 마이그레이션.
 * - 조문 지문: 카드와 같은 사용자 편집 보존 규칙.
 * - preserve-edit 지문 전진 중단: 편집을 되돌리면 팩 갱신을 다시 받는다.
 * - 삭제한 팩 항목 툼스톤: 재적용·동기화에서 되살아나지 않는다.
 */

const TODAY = "2026-12-30";
const b48 = await import("../src/lib/batch48.ts");
const b72 = await import("../src/lib/batch72.ts");
const b74 = await import("../src/lib/batch74.ts");
const idb = await import("../src/lib/idbStore.ts");
const data = await import("../src/lib/publicData.ts");
const { mergeGichulPack } = await import("../src/lib/gichul.ts");
const { mergeSyncDownload } = await import("../src/lib/batch63.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { parseImportedState, exportState } = await import("../src/lib/store.ts");

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const slot = (id, createdAt, json = `{"id":"${id}"}`) => ({
  id, createdAt, label: "교체 전 상태", json,
});

/* 스냅샷 원자성 ------------------------------------------------------ */

test("배치 79 슬롯 엄격 판정: 빈 저장소와 손상을 구분한다", () => {
  assert.equal(b72.parseSnapshotSlotsStrict(null).status, "empty");
  assert.equal(b72.parseSnapshotSlotsStrict("").status, "empty");
  assert.equal(b72.parseSnapshotSlotsStrict("[]").status, "empty");
  const ok = b72.parseSnapshotSlotsStrict(JSON.stringify([slot("a", "2026-12-30T00:00:00Z")]));
  assert.equal(ok.status, "ok");
  assert.equal(ok.slots.length, 1);
  // 손상 JSON·배열 아님·항목 모양 깨짐·문자열 아닌 원문은 전부 손상이다.
  // 예전에는 []로 돌려줘 저장 경로가 전체를 덮어써 슬롯을 잃었다.
  for (const raw of ["{깨짐", "{}", "[1]", '[{"id":"a"}]', 42, { slots: [] }]) {
    assert.equal(b72.parseSnapshotSlotsStrict(raw).status, "corrupt", String(raw));
  }
  // 읽을 수 있는 슬롯은 후보 표시용으로 남긴다.
  const partial = b72.parseSnapshotSlotsStrict(
    JSON.stringify([slot("a", "2026-12-30T00:00:00Z"), { id: "b" }]),
  );
  assert.equal(partial.status, "corrupt");
  assert.equal(partial.slots.length, 1);
});

test("배치 79 슬롯 원자 갱신 계획: 두 탭 인터리빙에도 슬롯이 유실되지 않는다", () => {
  // 단일 트랜잭션 안에서는 각 탭이 직전 커밋 결과를 읽고 병합한다.
  const tabA = b74.planSnapshotSlotsUpdate(null, slot("a", "2026-12-30T01:00:00Z"));
  assert.equal(tabA.status, "ok");
  const tabB = b74.planSnapshotSlotsUpdate(tabA.json, slot("b", "2026-12-30T02:00:00Z"));
  assert.equal(tabB.status, "ok");
  assert.deepEqual(tabB.slots.map((s) => s.id), ["b", "a"]);
  // 손상 원문이면 쓰기 계획 자체를 만들지 않는다(덮어쓰기 중단).
  const corrupt = b74.planSnapshotSlotsUpdate("{깨짐", slot("c", "2026-12-30T03:00:00Z"));
  assert.equal(corrupt.status, "corrupt");
  assert.equal("json" in corrupt, false);
});

test("배치 79 레거시 마이그레이션 계획: 손상 슬롯은 덮지 않는다", () => {
  const single = JSON.stringify({ exportedAt: "2026-12-29T00:00:00Z", state: "{}" });
  const migrate = b74.planSnapshotMigration(null, single, "2026-12-29T00:00:00Z");
  assert.equal(migrate.status, "migrate");
  assert.equal(migrate.slots[0].id, "legacy");
  assert.equal(migrate.slots[0].createdAt, "2026-12-29T00:00:00Z");
  const already = b74.planSnapshotMigration(
    JSON.stringify([slot("a", "2026-12-30T00:00:00Z")]), single, "",
  );
  assert.equal(already.status, "already");
  assert.equal(b74.planSnapshotMigration("{깨짐", single, "").status, "corrupt");
  assert.equal(b74.planSnapshotMigration(null, null, "").status, "none");
  assert.equal(b74.planSnapshotMigration(null, 42, "").status, "none");
});

test("배치 79 IndexedDB 미지원 환경: 오류·빈 저장소와 구분해 unavailable", async () => {
  assert.equal(typeof indexedDB, "undefined");
  assert.equal((await idb.appendSnapshotSlotAtomic(slot("a", "2026-12-30T00:00:00Z"))).status, "unavailable");
  assert.equal((await idb.migrateLegacySnapshotAtomic(() => "")).status, "unavailable");
  assert.equal((await idb.saveSnapshotToIdbIfAbsent("{}")).status, "unavailable");
  assert.equal((await idb.loadSnapshotSlotsResult()).status, "unavailable");
});

test("배치 79 배선: 슬롯 저장은 단일 readwrite 트랜잭션, 교체는 스냅샷 먼저", () => {
  const store = read("src/lib/idbStore.ts");
  assert.match(store, /database\.transaction\(STORE, "readwrite"\)/);
  assert.match(store, /planSnapshotSlotsUpdate\(raw, slot\)/);
  const backup = read("src/components/BackupTab.tsx");
  assert.match(backup, /appendSnapshotSlotAtomic\(slot\)/);
  assert.match(backup, /migrateLegacySnapshotAtomic\(capturedAtOf\)/);
  assert.match(backup, /saveSnapshotToIdbIfAbsent\(localRaw\)/);
  // 별도 트랜잭션 읽기-쓰기 경로는 더 이상 쓰지 않는다.
  assert.doesNotMatch(backup, /loadSnapshotSlotsRaw|saveSnapshotSlotsRaw/);
  // 손상·오류는 사용자에게 알린다.
  assert.match(backup, /snapshotWarning/);
  assert.match(backup, /덮어쓰지 않았습니다/);
  // 교체 순서: 적용 시점 스냅샷 저장을 기다린 뒤 update를 적용한다.
  const snapshotAt = backup.indexOf("latestSnapshot = await saveSnapshotOf(latestBefore)");
  const updateAt = backup.indexOf("await update((latest) => {", snapshotAt);
  assert.ok(snapshotAt >= 0 && updateAt > snapshotAt);
});

/* 카드 안정 ID -------------------------------------------------------- */

test("배치 79 카드 안정 ID: 앞면 해시라 중간 삽입에도 기존 ID가 그대로다", () => {
  const cards = data.publicCards(TODAY);
  assert.ok(cards.every((c) => /^public-card-h-[0-9a-f]{16}$/.test(c.id)));
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
  assert.equal(new Set(cards.map((c) => c.front)).size, cards.length);
  // 중간 삽입 시뮬레이션: 새 앞면을 끼워 넣어도 나머지 ID는 변하지 않는다.
  const fronts = cards.slice(0, 10).map((c) => c.front);
  const before = fronts.map((f) => b48.stablePackCardId(f));
  const inserted = [...fronts.slice(0, 5), "[신규] 중간 삽입 카드?", ...fronts.slice(5)];
  const after = inserted.map((f) => b48.stablePackCardId(f));
  assert.deepEqual(after.filter((_, i) => i !== 5), before);
});

test("배치 79 레거시 카드 마이그레이션: 인덱스가 어긋나도 진행은 앞면을 따라간다", () => {
  const base = seedState(TODAY);
  const pack = data.publicCards(TODAY);
  // 레거시 상태 흉내: 팩 카드에 인덱스 ID를 붙이고 순서를 섞는다.
  // 첫 팩 카드는 public-card-1이지만 배열 맨 뒤에 둔다.
  const legacyCards = base.cards
    .filter((c) => !c.id.startsWith("public-card-"))
    .concat(
      pack.map((c, i) => ({
        ...c,
        id: `public-card-${i + 1}`,
        reviews: i === 0 ? 9 : 0,
        dueDate: i === 0 ? "2027-03-01" : c.dueDate,
      })).reverse(),
    );
  const merged = data.mergePublicPack({ ...base, cards: legacyCards }, TODAY);
  assert.equal(merged.addedCards, 0);
  const first = merged.state.cards.find((c) => c.front === pack[0].front);
  assert.equal(first.id, pack[0].id);
  assert.equal(first.reviews, 9);
  assert.equal(first.dueDate, "2027-03-01");
  assert.ok(merged.state.cards.every((c) => !b48.isLegacyPackCardId(c.id)));
});

test("배치 79 레거시 카드 마이그레이션: 앞면을 고친 카드도 지문으로 이어받는다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const pack = data.publicCards(TODAY);
  const target = pack[3];
  // 앞면·뒷면을 고치고 ID를 레거시 인덱스로 되돌린 상태.
  // 저장 지문(적용 시점 팩 내용)이 정체를 알려준다.
  const legacy = {
    ...once.state,
    cards: once.state.cards.map((c) =>
      c.id === target.id
        ? { ...c, id: "public-card-4", front: "내가 고친 앞면", back: "내 메모", reviews: 4 }
        : c),
    packFingerprints: {
      ...once.state.packFingerprints,
      "public-card-4": once.state.packFingerprints[target.id],
    },
  };
  delete legacy.packFingerprints[target.id];
  const merged = data.mergePublicPack(legacy, TODAY);
  assert.equal(merged.addedCards, 0);
  const kept = merged.state.cards.find((c) => c.id === target.id);
  assert.equal(kept.front, "내가 고친 앞면");
  assert.equal(kept.back, "내 메모");
  assert.equal(kept.reviews, 4);
  // 지문 키도 안정 ID로 옮겨지고 기준은 전진하지 않는다.
  assert.equal(
    merged.state.packFingerprints[target.id],
    once.state.packFingerprints[target.id],
  );
  assert.equal(merged.state.packFingerprints["public-card-4"], undefined);
});

test("배치 79 저장 정규화: 레거시 카드 ID와 지문 키를 안정 ID로 옮긴다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const pack = data.publicCards(TODAY);
  const legacy = {
    ...once.state,
    cards: once.state.cards.map((c) => {
      const i = pack.findIndex((p) => p.id === c.id);
      return i >= 0 ? { ...c, id: `public-card-${i + 1}`, reviews: i === 0 ? 7 : c.reviews } : c;
    }),
    packFingerprints: Object.fromEntries(
      Object.entries(once.state.packFingerprints).map(([id, fp]) => {
        const i = pack.findIndex((p) => p.id === id);
        return [i >= 0 ? `public-card-${i + 1}` : id, fp];
      }),
    ),
  };
  const restored = parseImportedState(exportState(legacy));
  const first = restored.cards.find((c) => c.front === pack[0].front);
  assert.equal(first.id, pack[0].id);
  assert.equal(first.reviews, 7);
  assert.equal(
    restored.packFingerprints[pack[0].id],
    once.state.packFingerprints[pack[0].id],
  );
  assert.ok(restored.cards.every((c) => !b48.isLegacyPackCardId(c.id)));
});

/* 조문 지문 ----------------------------------------------------------- */

test("배치 79 조문 지문: 사용자 편집은 팩 확인일과 무관하게 보존된다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const target = once.state.statutes.find((s) => s.id.startsWith("public-statute-"));
  assert.ok(once.state.packFingerprints[target.id], "조문 지문이 기록된다");
  const edited = {
    ...once.state,
    statutes: once.state.statutes.map((s) =>
      s.id === target.id ? { ...s, body: "내가 대조한 본문", checkedAt: "2026-12-31" } : s),
  };
  const merged = data.mergePublicPack(edited, TODAY);
  assert.equal(
    merged.state.statutes.find((s) => s.id === target.id).body,
    "내가 대조한 본문",
  );
  assert.ok(merged.preservedEdits >= 1);
  // 기준 지문은 전진하지 않는다.
  assert.equal(
    merged.state.packFingerprints[target.id],
    once.state.packFingerprints[target.id],
  );
});

test("배치 79 조문 지문: 고치지 않은 조문은 확인일이 새것이어도 갱신된다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const target = once.state.statutes.find((s) => s.id.startsWith("public-statute-"));
  const packBody = target.body;
  // 옛 팩 본문을 들고 있고 기준 지문이 그 본문과 같은 상태.
  // checkedAt이 팩보다 새것이어도(예전 규칙이면 갱신 차단) 지문이
  // 미수정을 증명하므로 새 원문으로 갱신돼야 한다.
  const oldStatute = { ...target, body: "구본문", checkedAt: "2027-01-01" };
  const legacy = {
    ...once.state,
    statutes: once.state.statutes.map((s) => (s.id === target.id ? oldStatute : s)),
    packFingerprints: {
      ...once.state.packFingerprints,
      [target.id]: b48.contentFingerprint(b48.statutePackContent(oldStatute)),
    },
  };
  const merged = data.mergePublicPack(legacy, TODAY);
  assert.equal(merged.state.statutes.find((s) => s.id === target.id).body, packBody);
  assert.ok(merged.updatedStatutes >= 1);
});

test("배치 79 조문 레거시: 지문 없는 편집은 보존하고 기준을 입양한다", () => {
  const base = seedState(TODAY);
  const target = base.statutes.find((s) => s.id.startsWith("public-statute-"));
  const legacy = {
    ...base,
    packFingerprints: undefined,
    statutes: base.statutes.map((s) =>
      s.id === target.id
        ? { ...s, body: "내가 대조한 본문", checkedAt: "2026-12-31", needsCheck: false }
        : s),
  };
  const merged = data.mergePublicPack(legacy, TODAY);
  assert.equal(
    merged.state.statutes.find((s) => s.id === target.id).body,
    "내가 대조한 본문",
  );
  // 팩 지문을 기준으로 입양해 이후 확인일 규칙에 덮이지 않는다.
  const packStatute = data.publicStatutes().find((s) => s.id === target.id);
  assert.equal(
    merged.state.packFingerprints[target.id],
    b48.contentFingerprint(b48.statutePackContent(packStatute)),
  );
  const again = data.mergePublicPack(merged.state, TODAY);
  assert.equal(
    again.state.statutes.find((s) => s.id === target.id).body,
    "내가 대조한 본문",
  );
});

/* preserve-edit 지문 전진 중단 ---------------------------------------- */

test("배치 79 preserve-edit: 기준 지문이 전진하지 않아 되돌리면 갱신받는다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const pack = data.publicCards(TODAY);
  const target = pack[0];
  const originalBack = "원래 팩 뒷면";
  const baseFp = b48.contentFingerprint(
    b48.cardPackContent({ front: target.front, back: originalBack, kind: target.kind }),
  );
  const edited = {
    ...once.state,
    cards: once.state.cards.map((c) =>
      c.id === target.id ? { ...c, back: "내 편집" } : c),
    packFingerprints: { ...once.state.packFingerprints, [target.id]: baseFp },
  };
  const preserved = data.mergePublicPack(edited, TODAY);
  assert.equal(
    preserved.state.cards.find((c) => c.id === target.id).back,
    "내 편집",
  );
  assert.equal(preserved.state.packFingerprints[target.id], baseFp);
  // 편집을 원래 팩 내용으로 되돌리면 update 판정으로 풀린다.
  const reverted = {
    ...preserved.state,
    cards: preserved.state.cards.map((c) =>
      c.id === target.id ? { ...c, back: originalBack } : c),
  };
  const updated = data.mergePublicPack(reverted, TODAY);
  assert.equal(
    updated.state.cards.find((c) => c.id === target.id).back,
    target.back,
  );
});

test("배치 79 기출 preserve-edit: 기준 지문 유지와 되돌리기 복구", () => {
  const base = seedState(TODAY);
  const q = {
    id: "official-test-1", subject: "민법", stem: "문항", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, explanation: "해설 v1", source: "official",
    createdAt: "2026-12-30T00:00:00Z",
  };
  const applied = mergeGichulPack(base, [q], []);
  const edited = {
    ...applied.state,
    questions: applied.state.questions.map((x) =>
      x.id === q.id ? { ...x, explanation: "내 해설" } : x),
  };
  const packV2 = [{ ...q, explanation: "해설 v2" }];
  const preserved = mergeGichulPack(edited, packV2, []);
  assert.equal(
    preserved.state.questions.find((x) => x.id === q.id).explanation,
    "내 해설",
  );
  assert.equal(
    preserved.state.packFingerprints[q.id],
    applied.state.packFingerprints[q.id],
  );
  const reverted = {
    ...preserved.state,
    questions: preserved.state.questions.map((x) =>
      x.id === q.id ? { ...x, explanation: "해설 v1" } : x),
  };
  const updated = mergeGichulPack(reverted, packV2, []);
  assert.equal(
    updated.state.questions.find((x) => x.id === q.id).explanation,
    "해설 v2",
  );
});

/* 툼스톤 -------------------------------------------------------------- */

test("배치 79 툼스톤: 삭제한 팩 카드·조문은 재적용해도 되살아나지 않는다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const card = once.state.cards.find((c) => c.id.startsWith("public-card-"));
  const statute = once.state.statutes.find((s) => s.id.startsWith("public-statute-"));
  const deleted = {
    ...once.state,
    cards: once.state.cards.filter((c) => c.id !== card.id),
    statutes: once.state.statutes.filter((s) => s.id !== statute.id),
    packTombstones: b48.addPackTombstone(
      b48.addPackTombstone(undefined, card.id),
      statute.id,
    ),
  };
  const merged = data.mergePublicPack(deleted, TODAY);
  assert.equal(merged.addedCards, 0);
  assert.equal(merged.addedStatutes, 0);
  assert.ok(merged.skippedTombstoned >= 2);
  assert.ok(!merged.state.cards.some((c) => c.id === card.id));
  assert.ok(!merged.state.statutes.some((s) => s.id === statute.id));
  // 의도적 제외는 팩 미완성으로 세지 않는다.
  assert.equal(data.publicPackStatus(merged.state).complete, true);
  // 사용자 항목 삭제는 툼스톤에 기록하지 않는다.
  assert.equal(b48.addPackTombstone(undefined, "user-card-1"), undefined);
});

test("배치 79 툼스톤: 동기화 병합에서 합집합 전파되고 항목이 제거된다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const card = once.state.cards.find((c) => c.id.startsWith("public-card-"));
  const local = {
    ...once.state,
    cards: once.state.cards.filter((c) => c.id !== card.id),
    packTombstones: [card.id],
  };
  const remote = { ...once.state, packTombstones: undefined };
  const merged = mergeSyncDownload(local, remote, undefined, {
    propagateDeletions: false,
  });
  assert.ok(!merged.cards.some((c) => c.id === card.id));
  assert.deepEqual(merged.packTombstones, [card.id]);
});

test("배치 79 툼스톤: 백업 왕복에서 유지되고 깨진 항목은 걸러진다", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const card = once.state.cards.find((c) => c.id.startsWith("public-card-"));
  const withTombstone = { ...once.state, packTombstones: [card.id] };
  const restored = parseImportedState(exportState(withTombstone));
  assert.deepEqual(restored.packTombstones, [card.id]);
  const dirty = JSON.parse(exportState(withTombstone));
  dirty.packTombstones = [card.id, "user-x", 42, card.id];
  assert.deepEqual(parseImportedState(JSON.stringify(dirty)).packTombstones, [card.id]);
});
