import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluateRagAnswer,
  evaluateRagPrompt,
  runRagBenchmark,
  splitPopDigits,
} from "../src/lib/batch44.ts";
import { buildTutorPrompt } from "../src/lib/tutor.ts";

const snippets = [
  { id: "s1", kind: "조문", title: "감정평가에 관한 규칙 제14조", body: "공시지가기준법 그 밖의 요인 보정 적용 기준" },
  { id: "s2", kind: "암기 카드", title: "기준시점", body: "감정평가 기준시점 가격조사완료일 구분" },
  { id: "s3", kind: "2차 문제", title: "토지보상 재결", body: "재결 신청 이의신청 절차 보상법규" },
];

test("배치44 RAG 답변 점검: 인용·출처·축 분리·과장 표현", () => {
  const ranked = [{ ...snippets[0], score: 3, citation: "S1" }];
  const good = evaluateRagAnswer(
    "법령 근거: [S1] 조문에 따릅니다. AI 판단: 시험에서는 적용 순서를 봅니다. 확인 필요하면 원문 확인하세요.",
    ranked,
  );
  assert.ok(good.every((c) => c.pass));
  const bad = evaluateRagAnswer("무조건 합격합니다.", ranked);
  assert.equal(bad.find((c) => c.id === "citation").pass, false);
  assert.equal(bad.find((c) => c.id === "absolute").pass, false);
});

test("배치44 근거 없을 때 없는 출처를 만들지 않으면 통과", () => {
  const criteria = evaluateRagAnswer("등록 자료에서 확인되지 않습니다.", []);
  assert.equal(criteria.find((c) => c.id === "citation").pass, true);
  assert.equal(criteria.find((c) => c.id === "source").pass, true);
});

test("배치44 프롬프트 가드레일 점검", () => {
  const prompt = buildTutorPrompt("질문", [{ ...snippets[0], score: 1, citation: "S1" }]);
  const criteria = evaluateRagPrompt(prompt);
  assert.equal(criteria.find((c) => c.id === "prompt-citation").pass, true);
  assert.equal(criteria.find((c) => c.id === "prompt-no-guess").pass, true);
  // 배치 66: 기본 프롬프트에도 법령 근거/AI 판단 축 분리 지시가 들어간다.
  assert.equal(criteria.find((c) => c.id === "prompt-axis").pass, true);
});

test("배치44 로컬 RAG 벤치마크: 변형 비교와 probe 커버리지", () => {
  const result = runRagBenchmark(snippets);
  assert.equal(result.probes.length, 10); // 배치 66 과목별 probe
  assert.equal(result.variants.length, 3);
  const evidence = result.variants.find((v) => v.id === "evidence");
  const balanced = result.variants.find((v) => v.id === "balanced");
  assert.ok(evidence.score >= balanced.score);
  assert.equal(result.bestVariantId, "evidence");
  assert.match(result.note, /채점 근거가 아닙니다/);
});

test("배치44 숫자 팝인 자리 분해와 지연", () => {
  const parts = splitPopDigits("12/30");
  assert.deepEqual(parts.map((p) => p.char), ["1", "2", "/", "3", "0"]);
  assert.deepEqual(parts.filter((p) => p.digit).map((p) => p.delayMs), [0, 35, 70, 105]);
});

test("배치44 모션 CSS: 리사이즈·팝인·모달·reduced-motion", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.today-group\.motion-resize/);
  assert.match(css, /@keyframes number-pop-in/);
  assert.match(css, /@keyframes modal-pop-in/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{[^}]*\.number-pop-digit/);
  const tutor = readFileSync(new URL("../src/components/TutorTab.tsx", import.meta.url), "utf8");
  assert.match(tutor, /RAG 프롬프트 품질 벤치마크/);
  assert.match(tutor, /runRagBenchmark\(snippets\)/);
});
