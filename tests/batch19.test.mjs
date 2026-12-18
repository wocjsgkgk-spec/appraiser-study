import assert from "node:assert/strict";
import test from "node:test";
import {
  LOCAL_LLM_PRESETS,
  buildLocalTaskPrompt,
  localModelsUrl,
  mixedContentWarning,
  normalizeBrowserLocalUrl,
  normalizeLocalLlmSettings,
  parseModelNames,
} from "../src/lib/localLlm.ts";

test("로컬 LLM 프리셋: Ollama·LM Studio·llama.cpp 기본 포트", () => {
  const byId = Object.fromEntries(LOCAL_LLM_PRESETS.map((p) => [p.id, p]));
  assert.equal(byId.ollama.baseUrl, "http://localhost:11434");
  assert.equal(byId.lmstudio.baseUrl, "http://localhost:1234");
  assert.equal(byId.llamacpp.baseUrl, "http://localhost:8080");
  assert.ok(byId.ollama.guide.includes("OLLAMA_ORIGINS"));
});

test("로컬 LLM 설정 정규화: 손상 값은 기본값, 모델 공백 제거", () => {
  assert.equal(normalizeLocalLlmSettings(null).presetId, "ollama");
  assert.equal(normalizeLocalLlmSettings("x").baseUrl, "http://localhost:11434");
  const s = normalizeLocalLlmSettings({
    presetId: "lmstudio",
    baseUrl: " http://localhost:1234 ",
    model: " qwen ",
    useForTutor: false,
  });
  assert.equal(s.model, "qwen");
  assert.equal(s.useForTutor, false);
  assert.equal(normalizeLocalLlmSettings({ presetId: "없음" }).presetId, "ollama");
});

test("브라우저 로컬 주소 검증과 모델 목록 URL", () => {
  assert.equal(normalizeBrowserLocalUrl("http://localhost:11434/"), "http://localhost:11434");
  assert.equal(normalizeBrowserLocalUrl("http://169.254.169.254"), null);
  assert.equal(normalizeBrowserLocalUrl("ftp://localhost"), null);
  assert.equal(localModelsUrl("http://localhost:11434"), "http://localhost:11434/v1/models");
  assert.equal(localModelsUrl("https://t.example/v1"), "https://t.example/v1/models");
});

test("혼합 콘텐츠 경고: https 앱에서 사설 IP만 경고, localhost는 허용", () => {
  assert.equal(mixedContentWarning("http://localhost:11434", "https:"), "");
  assert.equal(mixedContentWarning("http://127.0.0.1:1234", "https:"), "");
  assert.ok(mixedContentWarning("http://192.168.0.10:11434", "https:").includes("혼합 콘텐츠"));
  assert.equal(mixedContentWarning("http://192.168.0.10:11434", "http:"), "");
  assert.equal(mixedContentWarning("https://tunnel.example", "https:"), "");
});

test("모델 목록 파싱: OpenAI 호환과 Ollama 형식, 중복 제거", () => {
  assert.deepEqual(
    parseModelNames({ data: [{ id: "qwen2.5:7b" }, { id: "qwen2.5:7b" }, { id: "" }] }),
    ["qwen2.5:7b"],
  );
  assert.deepEqual(
    parseModelNames({ models: [{ name: "llama3.1:8b" }, { name: "gemma3:4b" }] }),
    ["llama3.1:8b", "gemma3:4b"],
  );
  assert.deepEqual(parseModelNames(null), []);
  assert.deepEqual(parseModelNames({ data: "x" }), []);
});

test("작은 작업 프롬프트: 초안 원칙과 근거 지어내기 금지 포함", () => {
  for (const id of ["summarize", "card-draft", "explain-easy", "outline-draft", "wrong-note"]) {
    const prompt = buildLocalTaskPrompt(id, "공시지가기준법 순서");
    assert.ok(prompt.includes("초안"), id);
    assert.ok(prompt.includes("지어내지"), id);
    assert.ok(prompt.includes("채점"), id);
    assert.ok(prompt.includes("공시지가기준법 순서"), id);
  }
  assert.ok(buildLocalTaskPrompt("card-draft", "x").includes("앞면"));
  assert.ok(buildLocalTaskPrompt("outline-draft", "x").includes("본문은 쓰지"));
});
