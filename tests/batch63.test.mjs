import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const d2 = JSON.parse(readFileSync("public/data/gichul2.json", "utf8"));
const b63 = await import("../src/lib/batch63.ts");
const pd = await import("../src/lib/publicData.ts");
const g = await import("../src/lib/gichul.ts");
const { seedState } = await import("../src/lib/seed.ts");
const { parseImportedState, exportState } = await import("../src/lib/store.ts");
const { searchAll, resetSearchCache } = await import("../src/lib/search.ts");
const { MAX_SYNC_BYTES } = await import("../src/lib/sync.ts");
const TODAY = "2026-12-28";

test("배치 63: 해설 메모 120문항 추가, 총 2,245문항·잔여 275문항", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 2245); // 배치 62의 1,836 + 배치 63의 120
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 510, "경제학원론": 404, "부동산학원론": 412,
    "감정평가관계법규": 514, "회계학": 405,
  });
  assert.equal(d1.questions.length - memo.length, 275);
  for (const q of memo) {
    if (q.acceptedAnswers.length !== 1) continue;
    const body = q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1] ?? "";
    if (body.includes("최종정답은")) {
      assert.ok(body.includes(`최종정답은 ${q.acceptedAnswers[0] + 1}번입니다`), q.id);
    }
  }
});

test("배치 63: 카드 436·연습 412·논술 69, 과목 균형·정답 분산", () => {
  assert.equal(pd.publicCards(TODAY).length, 436);
  assert.equal(pd.publicQuestions().length, 412);
  assert.equal(pd.publicEssays().length, 75);
  const dist = pd.publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 76, kind);
  }
  const freshQ = pd.publicQuestions().filter((q) => q.id.startsWith("public-q-b63-"));
  assert.equal(freshQ.length, 20);
  const positions = [0, 0, 0, 0, 0];
  for (const q of freshQ) {
    assert.ok(q.stem.includes("[연습용]"), q.id);
    assert.equal(new Set(q.choices).size, 5, q.id);
    positions[q.answerIndex] += 1;
  }
  assert.deepEqual(positions, [4, 4, 4, 4, 4]);
  for (const essay of pd.publicEssays().filter((e) => e.id.includes("63"))) {
    assert.equal(essay.rubric.reduce((sum, r) => sum + r.maxScore, 0), 30, essay.id);
    assert.ok(essay.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
  }
});

test("배치 63 감사 P1-1: 동기화 페이로드는 기출 본문을 빼서 상한 안에 든다", () => {
  const base = seedState(TODAY);
  const merged = g.mergeGichulPack(base, d1.questions, d2.essays).state;
  const fullBytes = new TextEncoder().encode(exportState(merged)).length;
  assert.ok(fullBytes > MAX_SYNC_BYTES, `전체 ${fullBytes}바이트는 상한 초과가 전제`);
  const syncBytes = b63.syncPayloadBytes(merged);
  assert.ok(syncBytes < MAX_SYNC_BYTES, `동기화 ${syncBytes}바이트`);
  const syncState = b63.toSyncState(merged);
  assert.equal(syncState.questions.filter((q) => q.source === "official").length, 0);
  assert.equal(syncState.essays.filter((e) => e.source === "official").length, 0);
  // 사용자 기록은 유지된다
  assert.equal(syncState.cards.length, merged.cards.length);
  assert.equal(syncState.statutes.length, merged.statutes.length);
  assert.deepEqual(syncState.packFingerprints, merged.packFingerprints);
  // 북마크·직접 고친 기출은 본문째 올라간다
  const target = merged.questions.find((q) => q.source === "official");
  const edited = {
    ...merged,
    questions: merged.questions.map((q) =>
      q.id === target.id ? { ...q, bookmarked: true, explanation: "내 메모" } : q),
  };
  const kept = b63.toSyncState(edited).questions.find((q) => q.id === target.id);
  assert.ok(kept && kept.explanation === "내 메모");
  // 다운로드 병합: 서버 기록 + 이 기기 기출 본문
  const downloaded = b63.mergeSyncDownload(merged, syncState);
  assert.equal(
    downloaded.questions.filter((q) => q.source === "official").length,
    merged.questions.filter((q) => q.source === "official").length,
  );
  assert.equal(downloaded.essays.length, merged.essays.length);
});

test("배치 63 감사 P1-2: 팩 지문 4,085개가 저장 왕복에서 잘리지 않는다", () => {
  const base = seedState(TODAY);
  const fingerprints = Object.fromEntries(
    Array.from({ length: 4085 }, (_, i) => [`item-${i}`, `fp-${i}`]),
  );
  const restored = parseImportedState(exportState({ ...base, packFingerprints: fingerprints }));
  assert.equal(Object.keys(restored.packFingerprints).length, 4085);
});

test("배치 63 감사 P1-3/P2-6: 관련 기출 검색 이동·단원 옵션·해설 필터 분리", () => {
  const questions = [
    { id: "o1", subject: "민법", source: "official", unit: "2026년 제37회 기출" },
    { id: "r1", subject: "민법", source: "related", unit: "주택관리사보 2025년" },
    { id: "o2", subject: "민법", source: "official", unit: "2026년 제37회 기출" },
    { id: "r2", subject: "민법", source: "related", unit: "주택관리사보 2025년" },
  ];
  assert.deepEqual(b63.searchTargetPool(questions, "r2"), { mode: "related", index: 1 });
  assert.deepEqual(b63.searchTargetPool(questions, "o2"), { mode: "all", index: 1 });
  assert.equal(b63.searchTargetPool(questions, "none"), null);
  assert.deepEqual(
    b63.unitOptionsForPool(questions.filter((q) => q.source !== "related")),
    ["2026년 제37회 기출"],
  );
  assert.equal(b63.explanationFilterApplies("related"), false);
  assert.equal(b63.explanationFilterApplies("all"), true);
  assert.deepEqual(b63.questionCounts(questions), { core: 2, related: 2 });
  const quizTab = readFileSync("src/components/QuizTab.tsx", "utf8");
  assert.match(quizTab, /searchTargetPool/);
  assert.match(quizTab, /unitOptionsForPool/);
});

test("배치 63 감사 P1-4: 검색 색인 재사용·정확 일치 상한 시 퍼지 생략·관련 배지", () => {
  resetSearchCache();
  const base = seedState(TODAY);
  const state = {
    ...base,
    questions: [
      ...base.questions,
      {
        id: "rel-1", subject: "민법", stem: "표현대리에 관한 설명으로 옳은 것은?",
        choices: ["1", "2", "3", "4", "5"], answerIndex: 0, explanation: "",
        source: "related", createdAt: TODAY,
      },
    ],
  };
  const hits = searchAll(state, "표현대리", 8);
  assert.ok(hits.some((h) => h.id === "rel-1" && h.detail.includes("관련 자격 기출")));
  // 같은 상태 재검색도 같은 결과(캐시 경로)
  assert.deepEqual(searchAll(state, "표현대리", 8), hits);
  const searchSrc = readFileSync("src/lib/search.ts", "utf8");
  assert.match(searchSrc, /exact\.length < limit/);
  const palette = readFileSync("src/components/CommandPalette.tsx", "utf8");
  assert.match(palette, /debouncedQuery/);
  assert.match(palette, /포커스 트랩/);
});

test("배치 63 벤더링: lucide-react 버전 고정·named import·NOTICE 기록", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(pkg.dependencies["lucide-react"], "1.96.0");
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(page, /from "lucide-react"/);
  assert.doesNotMatch(page, /import \* as .*lucide/);
  const notice = readFileSync("docs/NOTICE.md", "utf8");
  assert.match(notice, /lucide-react \| 1\.96\.0/);
  assert.match(notice, /ISC/);
  assert.match(notice, /Feather/);
});
