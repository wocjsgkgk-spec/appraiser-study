import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTutorPrompt,
  extractiveAnswer,
  localAiChatUrl,
  normalizeLocalAiBaseUrl,
  rankSnippets,
} from "../src/lib/tutor.ts";
import { connectionStatus } from "../src/lib/status.ts";

const SNIPPETS = [
  {
    id: "s1",
    kind: "조문",
    title: "감정평가법 제3조",
    body: "감정평가의 기준과 공시지가기준법 적용 요건을 정한다.",
    meta: "개정일 2026-01-01",
  },
  {
    id: "c1",
    kind: "암기 카드",
    title: "공시지가기준법 순서",
    body: "표준지 선정, 시점수정, 지역요인, 개별요인, 그 밖의 요인 보정",
  },
  {
    id: "q1",
    kind: "1차 문제",
    title: "민법 문제",
    body: "물권 변동과 등기의 효력 해설",
  },
];

test("튜터 지식 검색: 관련 자료만 출처 번호와 함께 순위화", () => {
  const ranked = rankSnippets("공시지가기준법 적용 순서는?", SNIPPETS);
  assert.ok(ranked.length >= 2);
  assert.equal(ranked[0].citation, "S1");
  assert.ok(ranked.every((r) => r.id !== "q1"));
  assert.equal(rankSnippets("전혀 다른 주제 우주선", SNIPPETS).length, 0);
});

test("튜터 프롬프트: 근거 없으면 추측 금지와 출처 표기 지시 포함", () => {
  const ranked = rankSnippets("공시지가기준법", SNIPPETS);
  const prompt = buildTutorPrompt("공시지가기준법이란?", ranked);
  assert.ok(prompt.includes("[S1]"));
  assert.ok(prompt.includes("추측하지 말고"));
  assert.ok(prompt.includes("개정일 2026-01-01"));
});

test("추출형 답변: AI 없이 원문 제시, 자료 없으면 없다고 말함", () => {
  const ranked = rankSnippets("공시지가기준법", SNIPPETS);
  assert.ok(extractiveAnswer("공시지가기준법", ranked).includes("[S1]"));
  assert.ok(
    extractiveAnswer("우주선", []).includes("찾지 못했습니다"),
  );
});

test("로컬 AI 주소 검증: 메타데이터·자격증명·비http 차단, 경로 정규화", () => {
  assert.equal(normalizeLocalAiBaseUrl("http://localhost:1234/"), "http://localhost:1234");
  assert.equal(normalizeLocalAiBaseUrl("https://example.com/v1/"), "https://example.com/v1");
  assert.equal(normalizeLocalAiBaseUrl("http://169.254.169.254/latest"), null);
  assert.equal(normalizeLocalAiBaseUrl("http://user:pass@localhost:1234"), null);
  assert.equal(normalizeLocalAiBaseUrl("file:///etc/passwd"), null);
  assert.equal(normalizeLocalAiBaseUrl(""), null);
  assert.equal(localAiChatUrl("http://localhost:1234"), "http://localhost:1234/v1/chat/completions");
  assert.equal(localAiChatUrl("https://example.com/v1"), "https://example.com/v1/chat/completions");
});

test("연결 상태: 로컬 AI는 주소와 모델이 모두 있을 때만 1순위", () => {
  assert.equal(
    connectionStatus({ LOCAL_AI_BASE_URL: "http://localhost:1", LOCAL_AI_MODEL: "m" }).aiProvider,
    "local",
  );
  assert.equal(
    connectionStatus({ LOCAL_AI_BASE_URL: "http://localhost:1", GEMINI_API_KEY: "k" }).aiProvider,
    "gemini",
  );
});
