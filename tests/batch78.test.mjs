import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyAiGuard, recordAiTokens, refundAiCall, reserveAiCall } from "../src/lib/aiGuard.ts";
import { fetchJsonWithTimeout, FETCH_TIMEOUTS } from "../src/lib/batch77.ts";
import {
  availableEssayYears, classifyOriginalCheck, essayTotalPoints, essayYearSubjectSet,
  highlightSegments, initialLoadSaveBlocked, rubricMaxScores,
} from "../src/lib/batch78.ts";
import { deriveRubricKeywords, ruleBasedGrade } from "../src/lib/grading.ts";
import { parseMockDraft } from "../src/lib/draft.ts";

const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));

test("배치78 AI 가드: 일 호출과 월 토큰 초기화 분리·로컬 환불", () => {
  const jan31 = Date.UTC(2026, 0, 30, 14, 0); // KST 1/30 23:00
  const feb1 = Date.UTC(2026, 0, 31, 16, 0); // KST 2/1 01:00
  let s = emptyAiGuard(jan31);
  s = reserveAiCall(s, jan31, { dailyCallLimit: 10, monthlyTokenLimit: 100 }).state;
  s = recordAiTokens(s, jan31, 90);
  const nextDaySameMonth = reserveAiCall(s, jan31 + 2 * 3600_000, { dailyCallLimit: 10, monthlyTokenLimit: 100 });
  assert.equal(nextDaySameMonth.state.calls, 1);
  assert.equal(nextDaySameMonth.state.tokens, 90);
  const nextMonth = reserveAiCall(s, feb1, { dailyCallLimit: 10, monthlyTokenLimit: 100 });
  assert.equal(nextMonth.state.tokens, 0);
  assert.equal(refundAiCall(nextMonth.state, feb1).calls, 0);
});

test("배치78 fetch 본문 읽기까지 타임아웃", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (input, init) => Promise.resolve(new Response(new ReadableStream({
    start(controller) {
      init.signal.addEventListener("abort", () => controller.error(new Error("aborted")));
    },
  }), { headers: { "Content-Type": "application/json" } }));
  try {
    await assert.rejects(() => fetchJsonWithTimeout("https://example.invalid", {}, 20), /초 안에 끝나지 않아/);
  } finally { globalThis.fetch = original; }
  assert.equal(FETCH_TIMEOUTS.sync, 45000);
});

test("배치78 검색 하이라이트 정확 일치 분할", () => {
  assert.deepEqual(highlightSegments("공시지가와 공시지가", "공시지가"), [
    { text: "공시지가", hit: true }, { text: "와 ", hit: false }, { text: "공시지가", hit: true },
  ]);
  assert.deepEqual(highlightSegments("민법", ""), [{ text: "민법", hit: false }]);
});

test("배치78 rubric 실제 배점·과목 가중치·ID 통일·2026 키워드", () => {
  assert.equal(essayTotalPoints({ prompt: "답하시오. (40점) 물음 (10점)", examNumber: 1 }), 40);
  assert.equal(rubricMaxScores("감정평가실무", 40).reduce((a, b) => a + b, 0), 40);
  assert.equal(rubricMaxScores("감정평가 및 보상법규", 10)[0], 4.5);
  for (const e of d2.essays) {
    assert.deepEqual(e.rubric.map((r) => r.id), ["law-basis", "calc", "issue", "logic", "structure"]);
    assert.ok([10, 15, 20, 30, 35, 40].includes(Math.round(e.rubric.reduce((a, r) => a + r.maxScore, 0))));
  }
  const pilot = d2.essays.filter((e) => e.year === 2026);
  assert.equal(pilot.length, 12);
  assert.ok(pilot.every((e) => e.rubric.every((r) => r.keywords.length > 0)));
  assert.equal(pilot.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.maxScore, 0), 0), 300);
});

test("배치78 2차 연도×과목 세트와 초안 출처", () => {
  const set = essayYearSubjectSet(d2.essays, 2026, "감정평가실무");
  assert.equal(set.essays.length, 4);
  assert.deepEqual(set.essays.map((e) => e.examNumber), [1, 2, 3, 4]);
  assert.equal(availableEssayYears(d2.essays)[0], 2026);
  const draft = parseMockDraft(JSON.stringify({
    essayIds: Array.from({ length: 12 }, (_, i) => `e${i}`), answers: { e0: "답안" },
    limitMinutes: 120, savedAt: "2026-12-30T00:00:00Z", year: 2026, subject: "감정평가실무",
  }));
  assert.equal(draft.essayIds.length, 12);
  assert.equal(draft.year, 2026);
});

test("배치78 초기 로드 저장 가드와 원본확인 큐", () => {
  assert.equal(initialLoadSaveBlocked({ idbError: true, startedFromLocalFallback: true, corruptPreserved: null }), true);
  assert.equal(initialLoadSaveBlocked({ idbError: false, startedFromLocalFallback: false, corruptPreserved: false }), true);
  assert.equal(initialLoadSaveBlocked({ idbError: false, startedFromLocalFallback: false, corruptPreserved: true }), false);
  assert.equal(classifyOriginalCheck({ id: "a", grade: "missing", subject: "회계학", stem: "", choices: [] }).kind, "original-needed");
  assert.equal(classifyOriginalCheck({ id: "b", grade: "transcribed", subject: "회계학", stem: "계산", choices: ["1", "2", "3", "4", "5"] }).kind, "calc-verify");
  assert.equal(classifyOriginalCheck({ id: "c", grade: "transcribed", subject: "민법", stem: "조문", choices: ["가", "나"] }).kind, "statute-compare");
});

test("배치78 항목별 키워드와 법령 축 폴백", () => {
  const essay = {
    id: "e", subject: "감정평가이론", title: "t", prompt: "개념을 설명하시오.",
    modelAnswer: "Ⅰ. 서론 핵심개념 정의 Ⅱ. 요건 검토와 적용 Ⅲ. 결론",
    rubric: [
      { id: "law-basis", name: "법령", axis: "law", maxScore: 4, keywords: [], legalBasis: "확인" },
      { id: "calc", name: "계산", axis: "law", maxScore: 2, keywords: [], legalBasis: "확인" },
      { id: "structure", name: "구조", axis: "ai", maxScore: 2, keywords: [] },
    ], source: "official", createdAt: "2026-01-01",
  };
  assert.ok(deriveRubricKeywords(essay, "law", "law-basis").length > 0);
  assert.ok(deriveRubricKeywords(essay, "ai", "structure").includes("서론"));
  const grade = ruleBasedGrade(essay, essay.modelAnswer);
  assert.ok(grade.total > 0);
  assert.equal(grade.items[0].needsCheck, true);
});

test("배치78 배선: 오류 경계·CSP 보고 전용·다크 골드·자필 가드", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes('tab === "tutor" && <TabErrorBoundary'));
  assert.ok(page.includes('tab === "stats" && <TabErrorBoundary'));
  assert.ok(page.includes("highlightSegments"));
  assert.ok(readFileSync(new URL("../src/app/error.tsx", import.meta.url), "utf8").includes("다시 시도"));
  const cfg = readFileSync(new URL("../next.config.mjs", import.meta.url), "utf8");
  assert.ok(cfg.includes("Content-Security-Policy-Report-Only"));
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.ok(css.includes('html:not([data-theme="light"]){--gold:#e3b959'));
  assert.ok(css.includes('main[data-tab="law"] a{overflow-wrap:anywhere}'));
  const hw = readFileSync(new URL("../src/components/HandwrittenPanel.tsx", import.meta.url), "utf8");
  assert.ok(hw.includes("draftWriteDecision"));
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.ok(stats.includes("const MockQuestionList = memo"));
  assert.ok(stats.includes("200분 (연도 세트 실전)"));
});
