import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBatchPrompt,
  classificationAgreement,
  mergeBatchResults,
  parseClassifyRows,
  splitBulkText,
} from "../src/lib/batchAi.ts";
import {
  PROMPT_VARIANTS,
  applyVariantToPrompt,
  buildGradePrompt,
  normalizePromptVariant,
} from "../src/lib/promptLab.ts";
import { LOCAL_LLM_PRESETS } from "../src/lib/localLlm.ts";

test("대량 입력 조각 나누기: 문단 경계 유지, 긴 문단 강제 분할, 상한", () => {
  assert.deepEqual(splitBulkText(""), []);
  assert.deepEqual(splitBulkText("가\n\n나"), ["가\n\n나"]);
  const chunks = splitBulkText("가".repeat(300) + "\n\n" + "나".repeat(300), 400);
  assert.equal(chunks.length, 2);
  const long = splitBulkText("다".repeat(1000), 400);
  assert.deepEqual(long.map((c) => c.length), [400, 400, 200]);
  assert.equal(splitBulkText("라".repeat(5000), 400, 3).length, 3);
});

test("대량 분류·요약 프롬프트: 초벌 원칙과 표 형식, 조각 번호", () => {
  const classify = buildBatchPrompt("classify", "문제 본문", 1, 3);
  assert.ok(classify.includes("2번째 조각"));
  assert.ok(classify.includes("번호 | 과목 | 단원 후보"));
  assert.ok(classify.includes("지어내지"));
  assert.ok(classify.includes("확인 필요"));
  const summary = buildBatchPrompt("summarize-doc", "문서", 0, 1);
  assert.ok(summary.includes("핵심 개념"));
  assert.ok(summary.includes("채점"));
});

test("분류 표 파싱과 일치율: 표 아닌 줄 제외, 과목 일치 계산", () => {
  const a = parseClassifyRows(
    "설명 줄\n1 | 민법 | 물권 | 등기 | 높음\n2 | 회계학 | 재고 | 평가 | 보통\n- 3 | 민법 | 채권 | 이행 | 낮음",
  );
  assert.equal(a.length, 3);
  assert.equal(a[0].subject, "민법");
  const b = parseClassifyRows("1 | 민법 | 물권 | 등기 | 높음\n2 | 경제학원론 | 시장 | 수요 | 낮음");
  assert.deepEqual(classificationAgreement(a, b), { compared: 2, agreed: 1, ratio: 0.5 });
  assert.equal(classificationAgreement(a, []), null);
});

test("조각 결과 합치기: 실패 조각 표시 유지", () => {
  const merged = mergeBatchResults("classify", ["1 | 민법 | 물권 | 등기 | 높음", null]);
  assert.ok(merged.includes("조각 1/2"));
  assert.ok(merged.includes("처리 실패"));
  assert.ok(merged.includes("초안"));
});

test("프롬프트 변형: 정규화, 기본은 무변경, 근거 강화 지시 추가", () => {
  assert.equal(PROMPT_VARIANTS.length, 3);
  assert.equal(normalizePromptVariant("evidence"), "evidence");
  assert.equal(normalizePromptVariant("없음"), "balanced");
  assert.equal(applyVariantToPrompt("본문", "balanced"), "본문");
  assert.ok(applyVariantToPrompt("본문", "evidence").includes("근거"));
});

test("채점 프롬프트 변형: 근거 원칙 공통, 변형 지시 반영", () => {
  const essay = {
    id: "e1", subject: "감정평가이론", title: "제목", prompt: "지문",
    rubric: [{ id: "r1", name: "쟁점", maxScore: 10, axis: "law", keywords: ["공시지가"], legalBasis: "감정평가법" }],
    source: "user", createdAt: "2026-12-21",
  };
  for (const v of ["balanced", "evidence", "concise"]) {
    const prompt = buildGradePrompt(essay, "첫 문단\n\n둘째 문단", v);
    assert.ok(prompt.includes("근거 없는 감점은 금지"), v);
    assert.ok(prompt.includes("[문단 1] 둘째 문단"), v);
    assert.ok(prompt.includes("rubricId=r1"), v);
  }
  assert.ok(buildGradePrompt(essay, "답안", "evidence").includes("needsCheck=true"));
  assert.ok(buildGradePrompt(essay, "답안", "concise").includes("한 문장 이내"));
});

test("ds4 프리셋: 고사양·베타 전제 안내와 기본 주소", () => {
  const ds4 = LOCAL_LLM_PRESETS.find((p) => p.id === "ds4");
  assert.ok(ds4);
  assert.equal(ds4.baseUrl, "http://localhost:8000");
  assert.ok(ds4.guide.includes("64GB"));
  assert.ok(ds4.guide.includes("Ollama"));
});
