import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeSyncDownload, toSyncState, syncPayloadBytes } from "../src/lib/batch63.ts";
import { mergeGichulPack } from "../src/lib/gichul.ts";
import { parseImportedState, exportState } from "../src/lib/store.ts";
import { applyExplanationFilter } from "../src/lib/explanation.ts";
import { questionsToCsv, parseQuestionsCsv } from "../src/lib/csv.ts";

const baseState = (over = {}) => ({
  questions: [], essays: [], attempts: [], wrongNotes: [], answers: [],
  cards: [], statutes: [], usage: [], completions: {}, missionCompletions: {},
  mockExams: [], essayMocks: [], calcAttempts: [], clozeAttempts: [],
  studyLogs: [], quickNotes: [], planChecks: {}, packFingerprints: {},
  ...over,
});

test("배치 69 P0: 동기화 다운로드는 미업로드 로컬 기록을 지우지 않는다", () => {
  // base = 확인 시점 로컬 상태(서버와 공통 조상이 아님)
  const local = baseState({
    attempts: [{ id: "a1", questionId: "q1" }],
    cards: [{ id: "c1", reviews: 1 }],
    quickNotes: [{ id: "n1", text: "메모" }],
    completions: { "2026-12-30": ["q1"] },
    wrongNotes: [{ questionId: "q1", wrongCount: 1, lastWrongAt: "2026-12-30" }],
    examDates: { first: "2027-04-03" },
  });
  const remote = baseState({ examDates: {} });
  const merged = mergeSyncDownload(local, remote, local, { propagateDeletions: false });
  assert.equal(merged.attempts.length, 1);
  assert.equal(merged.cards.length, 1);
  assert.equal(merged.quickNotes.length, 1);
  assert.deepEqual(merged.completions, { "2026-12-30": ["q1"] });
  assert.equal(merged.wrongNotes.length, 1);
  assert.deepEqual(merged.examDates, { first: "2027-04-03" });
  // 다중 탭 재로딩(기본값)은 삭제 전파를 유지한다
  const base = baseState({ cards: [{ id: "c1", reviews: 1 }] });
  const tabMerged = mergeSyncDownload(baseState({ cards: [] }), base, base);
  assert.equal(tabMerged.cards.length, 0);
});

test("배치 69 P0: 재로드 정규화 뒤에도 팩 지문이 어긋나지 않는다", () => {
  const packQ = {
    id: "gichul1-test-1", subject: "민법", stem: "지문", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, acceptedAnswers: [0], explanation: "해설", source: "official",
    createdAt: "2026-12-30", year: 2026, examRound: 37, examNumber: 1,
    needsOriginal: false, sourceMemo: "출처",
  };
  const applied = mergeGichulPack(baseState(), [packQ], []).state;
  // 내보내기→가져오기 = 재로드 정규화 경로(needsOriginal:false → undefined)
  const reloaded = parseImportedState(exportState(applied));
  assert.equal(reloaded.questions[0].needsOriginal, undefined);
  // 고치지 않은 팩 항목은 동기화 업로드에서 본문이 빠져야 한다
  assert.equal(toSyncState(reloaded).questions.length, 0);
  // 팩 재적용 시 "직접 고친 항목"으로 오판하지 않는다
  const again = mergeGichulPack(reloaded, [{ ...packQ, explanation: "새 해설" }], []);
  assert.equal(again.preservedEdits, 0);
  assert.equal(again.updatedItems, 1);
  assert.equal(again.state.questions[0].explanation, "새 해설");
  assert.ok(syncPayloadBytes(reloaded) < 100_000);
});

test("배치 69: 해설 필터는 공식 기출만 대상으로 한다", () => {
  const qs = [
    { source: "official", explanation: "직접 작성 해설 메모(공식 해설 아님): x" },
    { source: "official", explanation: "공식 해설은 제공되지 않습니다." },
    { source: "sample", explanation: "" },
    { source: "related", explanation: "" },
    { source: "user", explanation: "내 해설" },
  ];
  assert.equal(applyExplanationFilter(qs, "with").length, 1);
  assert.equal(applyExplanationFilter(qs, "without").length, 1);
  assert.equal(applyExplanationFilter(qs, "all").length, 5);
});

test("배치 69: CSV 왕복에서 복수 정답이 유지되고 소수 정답은 버려진다", () => {
  const q = {
    id: "q1", subject: "민법", stem: "지문", choices: ["1", "2", "3", "4", "5"],
    answerIndex: 0, acceptedAnswers: [0, 2], explanation: "", source: "official", createdAt: "",
  };
  const csv = questionsToCsv([q]);
  const back = parseQuestionsCsv(csv, () => "new1", "2026-12-30");
  assert.deepEqual(back.items[0].acceptedAnswers, [0, 2]);
  const bad = parseQuestionsCsv(
    "subject,stem,choice1,choice2,choice3,choice4,choice5,answer\n민법,지문,1,2,3,4,5,1.5",
    () => "new2", "2026-12-30",
  );
  assert.equal(bad.items.length, 0);
  assert.equal(bad.skipped, 1);
});

test("배치 69 데이터: 보강 필요 0·실질 2,361·색인 62건", () => {
  const d1 = JSON.parse(readFileSync(new URL("../public/data/gichul1.json", import.meta.url), "utf8"));
  const memo = d1.questions.filter((q) => q.explanation?.includes("직접 작성 해설 메모"));
  const thin = memo.filter((q) => q.explanation.includes("관련 문항입니다. 법령 탭 조문 원문에서 요건을 확인") || q.explanation.includes("요건을 확인하고 각 보기와 대조하세요"));
  assert.equal(memo.length, 2361);
  assert.equal(thin.length, 0);
  const noMemo = d1.questions.filter((q) => !q.explanation?.includes("직접 작성 해설 메모"));
  assert.equal(noMemo.length, 159);
  assert.ok(noMemo.every((q) => q.needsOriginal === true));
  const idx = JSON.parse(readFileSync(new URL("../public/data/gichul-index.json", import.meta.url), "utf8"));
  assert.equal(idx.items.length, 62);
  assert.ok(!idx.items.some((i) => i.seq === "5210838"));
  assert.ok(idx.items.some((i) => i.seq === "5210839"));
});

test("배치 69 화면 배선: 색인 개별 주소·카드 aria 본문·다운로드 삭제 전파 끔", () => {
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /artlSeq=\$\{it\.seq\}/);
  assert.match(law, /Q-Net 등록일/);
  const cards = readFileSync(new URL("../src/components/CardsTab.tsx", import.meta.url), "utf8");
  assert.match(cards, /카드 앞면.*current\.front/s);
  const backup = readFileSync(new URL("../src/components/BackupTab.tsx", import.meta.url), "utf8");
  assert.match(backup, /propagateDeletions: false/);
  const notice = readFileSync(new URL("../docs/NOTICE.md", import.meta.url), "utf8");
  assert.match(notice, /배치 69/);
  assert.match(notice, /react-zoom-pan-pinch/);
});
