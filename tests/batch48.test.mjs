import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const TODAY = "2026-12-24";
const b48 = await import("../src/lib/batch48.ts");
const { initialRawCandidates } = await import("../src/lib/idbStore.ts");
const { hasSyncConflict } = await import("../src/lib/sync.ts");
const data = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { parseImportedState, exportState } = await import("../src/lib/store.ts");
const { searchAll } = await import("../src/lib/search.ts");

test("배치 48 저장 세대: 봉투 왕복과 구버전 원문 호환", () => {
  const wrapped = b48.wrapStoredState('{"a":1}', 7, 123456);
  const env = b48.parseStoredEnvelope(wrapped);
  assert.equal(env.json, '{"a":1}');
  assert.equal(env.generation, 7);
  assert.equal(env.savedAt, 123456);
  assert.equal(env.legacy, false);
  const legacy = b48.parseStoredEnvelope('{"a":2}');
  assert.equal(legacy.generation, 0);
  assert.equal(legacy.legacy, true);
  // 봉투 모양이 깨지면 원문 그대로 돌려 손상 복구 경로로 보낸다.
  assert.equal(b48.parseStoredEnvelope("{깨짐").json, "{깨짐");
});

test("배치 48 저장 세대: 폴백본이 최신이면 폴백본부터 읽는다", () => {
  // 배치 70: generation은 탭 로컬 카운터라 저장시각보다 우선하면
  // 뒤늦게 쓴 탭의 최신본이 옛 폴백본에 패배해 롤백이 고착된다.
  // 저장시각이 늦은 쪽이 먼저 오고 generation은 보조 기준이다.
  const idbNew = b48.wrapStoredState('{"v":"new"}', 3, 1000);
  const localOld = b48.wrapStoredState('{"v":"old"}', 5, 900);
  const ordered = initialRawCandidates(idbNew, localOld);
  assert.equal(ordered[0].source, "idb");
  assert.equal(ordered[0].savedAt, 1000);
  const localNew = b48.wrapStoredState('{"v":"new"}', 5, 900);
  // 같은 저장시각이면 세대, 그것도 같으면 IndexedDB 우선.
  const a = b48.wrapStoredState('{"v":"a"}', 5, 2000);
  const b = b48.wrapStoredState('{"v":"b"}', 5, 1000);
  assert.equal(initialRawCandidates(a, b)[0].source, "idb");
  assert.equal(initialRawCandidates(b, a)[0].source, "local");
  // 구버전 원문끼리는 IndexedDB 우선, 중복본은 한 번만.
  assert.equal(initialRawCandidates('{"v":1}', '{"v":2}')[0].source, "idb");
  assert.equal(initialRawCandidates('{"v":1}', '{"v":1}').length, 1);
  // 세대 있는 본이 구버전 원문보다 항상 최신이다.
  assert.equal(initialRawCandidates('{"v":"legacy"}', localNew)[0].source, "local");
});

test("배치 48 동기화: 기준 시각이 없으면 서버 행 존재 시 충돌", () => {
  assert.equal(hasSyncConflict("2026-12-24T01:00:00Z", null), true);
  assert.equal(hasSyncConflict(null, null), false);
  assert.equal(hasSyncConflict(null, "2026-12-24T00:00:00Z"), false);
  assert.equal(hasSyncConflict("2026-12-24T01:00:00Z", "2026-12-24T01:00:00.000Z"), false);
  assert.equal(hasSyncConflict("2026-12-24T01:00:00Z", "깨진시각"), true);
  const route = readFileSync(new URL("../src/app/api/sync/route.ts", import.meta.url), "utf8");
  assert.match(route, /if \(!force\) \{/);
  assert.doesNotMatch(route, /!force && baseUpdatedAt/);
});

test("배치 48 팩 지문 판정: 같으면 유지, 미수정이면 갱신, 수정이면 보존", () => {
  assert.equal(b48.packMergeDecision("a", "a", undefined), "keep");
  assert.equal(b48.packMergeDecision("a", "b", "a"), "update");
  assert.equal(b48.packMergeDecision("x", "b", "a"), "preserve-edit");
  assert.equal(b48.packMergeDecision("x", "b", undefined), "preserve-edit");
  assert.notEqual(
    b48.contentFingerprint({ front: "가" }),
    b48.contentFingerprint({ front: "나" }),
  );
});

test("배치 48 팩 재적용: 사용자가 고친 카드·문제·논술을 되돌리지 않는다", () => {
  const base = seedState(TODAY);
  const once = data.mergePublicPack(base, TODAY);
  assert.ok(Object.keys(once.state.packFingerprints ?? {}).length > 300);
  // 사용자가 팩 항목을 직접 고친다.
  const cardId = once.state.cards.find((c) => c.id.startsWith("public-card-")).id;
  const questionId = once.state.questions.find((q) => q.id.startsWith("public-q-")).id;
  const essayId = once.state.essays.find((e) => e.id.startsWith("public-essay-")).id;
  const edited = {
    ...once.state,
    cards: once.state.cards.map((c) =>
      c.id === cardId ? { ...c, back: "내가 고친 뒷면", reviews: 3 } : c),
    questions: once.state.questions.map((q) =>
      q.id === questionId ? { ...q, explanation: "내 해설", bookmarked: true } : q),
    essays: once.state.essays.map((e) =>
      e.id === essayId ? { ...e, title: "[연습] 내가 고친 제목" } : e),
  };
  const twice = data.mergePublicPack(edited, TODAY);
  assert.equal(twice.state.cards.find((c) => c.id === cardId).back, "내가 고친 뒷면");
  assert.equal(twice.state.cards.find((c) => c.id === cardId).reviews, 3);
  assert.equal(twice.state.questions.find((q) => q.id === questionId).explanation, "내 해설");
  assert.equal(twice.state.questions.find((q) => q.id === questionId).bookmarked, true);
  assert.equal(twice.state.essays.find((e) => e.id === essayId).title, "[연습] 내가 고친 제목");
  assert.equal(twice.preservedEdits, 3);
  // 세 번 적용해도 중복이 없고 보존이 유지된다(멱등).
  const thrice = data.mergePublicPack(twice.state, TODAY);
  assert.equal(thrice.state.cards.length, twice.state.cards.length);
  assert.equal(thrice.state.questions.length, twice.state.questions.length);
  assert.equal(thrice.preservedEdits, 3);
});

test("배치 48 팩 재적용: 지문 없는 구버전 수정본도 보존, 백업 왕복 유지", () => {
  const once = data.mergePublicPack(seedState(TODAY), TODAY);
  const cardId = once.state.cards.find((c) => c.id.startsWith("public-card-")).id;
  const legacyEdited = {
    ...once.state,
    packFingerprints: undefined,
    cards: once.state.cards.map((c) =>
      c.id === cardId ? { ...c, back: "구버전에서 고친 뒷면" } : c),
  };
  const merged = data.mergePublicPack(legacyEdited, TODAY);
  assert.equal(merged.state.cards.find((c) => c.id === cardId).back, "구버전에서 고친 뒷면");
  assert.ok(merged.preservedEdits >= 1);
  // 지문은 백업 내보내기/가져오기를 왕복해도 남는다.
  const roundTrip = parseImportedState(exportState(merged.state));
  assert.equal(
    roundTrip.packFingerprints[cardId],
    merged.state.packFingerprints[cardId],
  );
  // 깨진 지문 항목은 정규화에서 걸러진다.
  const dirty = JSON.parse(exportState(merged.state));
  dirty.packFingerprints = { ok: "abc", bad: 123, ["x".repeat(101)]: "y" };
  assert.deepEqual(parseImportedState(JSON.stringify(dirty)).packFingerprints, { ok: "abc" });
});

test("배치 48 검색: 결과가 항목 id를 들고 온다", () => {
  const state = data.mergePublicPack(seedState(TODAY), TODAY).state;
  const hits = searchAll(state, "지상권", 20);
  assert.ok(hits.length > 0);
  assert.ok(hits.every((h) => typeof h.id === "string" && h.id.length > 0));
  const statuteHit = hits.find((h) => h.kind === "법령 조문");
  assert.ok(state.statutes.some((s) => s.id === statuteHit.id));
});

test("배치 48 화면 구조: 다중 탭 보호·자필 교체·검색 이동·라벨·다크 대비", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /foreignSaveRef/);
  assert.match(page, /wrapStoredState\(JSON\.stringify\(next\), generationRef\.current/);
  assert.match(page, /goSearchHit/);
  assert.match(page, /항목으로 이동/);
  const hw = readFileSync(new URL("../src/components/HandwrittenPanel.tsx", import.meta.url), "utf8");
  assert.match(hw, /fileGenRef/);
  assert.match(hw, /if \(gen !== fileGenRef\.current\) return;/);
  // 배치 65: 파일 교체 시 파일명을 대조해, 다른 파일이면 옛 메모·펜 획을
  // 지우고 같은 파일 재업로드면 전사 초안을 유지한다(배치 48의 무조건
  // 초기화 단언을 대체).
  assert.match(hw, /handwrittenFileNameMismatch\(expectedName, displayName\)/);
  assert.match(hw, /setMemos\(\[\]\);\s*\n\s*setStrokes\(\[\]\);/);
  assert.match(hw, /keepTranscript/);
  assert.match(hw, /htmlFor="hw-memo-kind"/);
  const palette = readFileSync(new URL("../src/components/CommandPalette.tsx", import.meta.url), "utf8");
  assert.match(palette, /triggerRef\.current\?\.focus\(\)/);
  assert.match(palette, /targetId: h\.id/);
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.match(stats, /trend: trendSeries\(state, today, 28\)/);
  assert.doesNotMatch(stats, /<TrendChart points=\{trendSeries/);
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /\.hw-memo-item \{[^}]*background: #f4f6f9/);
  assert.match(css, /\.search-highlight/);
  for (const file of ["CardsTab", "LawTab", "EssayTab"]) {
    const src = readFileSync(new URL(`../src/components/${file}.tsx`, import.meta.url), "utf8");
    assert.match(src, /searchTarget/, file);
    assert.match(src, /htmlFor=/, file);
  }
});

test("배치 48 다크 대비: 메모 표면·완료 버튼 글자 대비 4.5 이상", () => {
  // 다크 표면(--surface-muted #18211b) 위 본문 글자(--text #eef2ea)
  assert.ok(b48.contrastRatio("#eef2ea", "#18211b") >= 4.5);
  // 다크 --good(#6fd598) 위 표면색 글자(--surface #1b241e)
  assert.ok(b48.contrastRatio("#1b241e", "#6fd598") >= 4.5);
  // 이전 흰 글자는 같은 배경에서 4.5에 못 미쳤다.
  assert.ok(b48.contrastRatio("#ffffff", "#6fd598") < 4.5);
});
