import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fetchWithTimeout, yearMockSet, availableMockYears } from "../src/lib/batch77.ts";
import { deriveRubricKeywords, ruleBasedGrade } from "../src/lib/grading.ts";
import { scoreMock } from "../src/lib/exam.ts";
import { parseFirstMockDraft, serializeFirstMockDraft } from "../src/lib/batch30.ts";

const q = (id, subject, year, examNumber, extra = {}) => ({
  id, subject, stem: "문제", choices: ["1", "2", "3", "4", "5"],
  answerIndex: 0, explanation: "", source: "official",
  createdAt: "2026-01-01", year, examNumber, ...extra,
});

test("배치77 fetch 타임아웃은 한국어 오류로 중단한다", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = (input, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(new Error("aborted")));
  });
  try {
    await assert.rejects(() => fetchWithTimeout("https://example.invalid", {}, 20), /초 안에 끝나지 않아/);
  } finally {
    globalThis.fetch = original;
  }
});

test("배치77 연도 세트는 과목·번호 순, missing 제외 수 표시", () => {
  const questions = [
    q("a", "회계학", 2026, 2), q("b", "민법", 2026, 5), q("c", "민법", 2026, 3),
    q("d", "민법", 2025, 1),
    q("e", "경제학원론", 2026, 1, { needsOriginal: true, stem: "[원문참조] 표" }),
    { ...q("f", "민법", 2026, 9), source: "sample" },
  ];
  const set = yearMockSet(questions, 2026);
  assert.deepEqual(set.questions.map((x) => x.id), ["c", "b", "a"]);
  assert.equal(set.totalInYear, 4);
  assert.equal(set.excludedMissing, 1);
  assert.deepEqual(availableMockYears(questions), [
    { year: 2026, total: 3, excludedMissing: 1 },
    { year: 2025, total: 1, excludedMissing: 0 },
  ]);
});

test("배치77 연도 세트 기록·초안에 연도가 남는다", () => {
  const questions = [q("a", "민법", 2026, 1)];
  const record = scoreMock(questions, { a: 0 }, 60, "2026-12-30T00:00:00.000Z", "m1", { year: 2026, excludedMissing: 2 });
  assert.equal(record.year, 2026);
  assert.deepEqual(record.questionIds, ["a"]);
  assert.equal(record.excludedMissing, 2);
  const draft = parseFirstMockDraft(serializeFirstMockDraft({
    questionIds: ["a"], answers: {}, limitMinutes: 0,
    startedAt: Date.now(), savedAt: "", year: 2026, excludedMissing: 2,
  }));
  assert.equal(draft.year, 2026);
  assert.equal(draft.excludedMissing, 2);
});

test("배치77 rubric 자동 추출에 채점기준 오염 키워드가 없다", () => {
  const essay = {
    id: "e1", subject: "감정평가실무", title: "t",
    prompt: "표준지공시지가를 기준으로 토지의 가치를 설명하시오. 「부동산 가격공시에 관한 법률」 제8조를 검토하시오.",
    modelAnswer: "Ⅰ. 서론 표준지공시지가의 의의 Ⅱ. 공시지가기준법 적용과 시점수정, 지역요인 비교 Ⅲ. 결론. 공식 채점기준 아님, 직접 작성한 예시 목차입니다.",
    rubric: [
      { id: "law-basis", name: "법령 근거", axis: "law", maxScore: 10, keywords: [] },
      { id: "issue", name: "쟁점 도출", axis: "ai", maxScore: 5, keywords: [] },
    ],
    source: "official", createdAt: "2026-01-01",
  };
  for (const axis of ["law", "ai"]) {
    const keywords = deriveRubricKeywords(essay, axis);
    assert.ok(!keywords.includes("채점기준"), `${axis}: ${keywords}`);
    assert.ok(!keywords.some((k) => /의$|를$|을$/.test(k) && k.length > 2), `${axis}: ${keywords}`);
  }
  // 문제문 베끼기가 예시 목차보다 잘 받지 않는다.
  const copyScore = ruleBasedGrade(essay, essay.prompt).total;
  const modelScore = ruleBasedGrade(essay, essay.modelAnswer).total;
  assert.ok(modelScore >= copyScore, `model ${modelScore} < copy ${copyScore}`);
});

test("배치77 타임아웃 없는 fetch가 남지 않았다(기존 타임아웃·object URL 제외)", () => {
  const files = [
    "src/lib/law.ts", "src/app/api/sync/route.ts", "src/components/shared.ts",
    "src/components/TutorTab.tsx", "src/components/LawTab.tsx",
    "src/components/BackupTab.tsx", "src/app/page.tsx",
  ];
  for (const file of files) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.ok(!/(?<![\w.])fetch\(/.test(src), file);
    assert.ok(src.includes("fetchWithTimeout") || src.includes("fetchJsonWithTimeout"), file); // 배치 78 본문 포함
  }
});

test("배치77 UI/UX: 다크 대비 토큰·PC select·줄바꿈·터치 영역", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.ok(css.includes("nav.tabs button.active{color:var(--accent-contrast)}"));
  assert.ok(css.includes("main select{max-width:560px}"));
  assert.ok(css.includes("word-break:keep-all;overflow-wrap:break-word"));
  assert.ok(css.includes(".source-link{min-height:40px}"));
  assert.ok(css.includes(".queue-check{"));
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes("TabErrorBoundary"));
  assert.ok(page.includes('className="queue-check"'));
});
