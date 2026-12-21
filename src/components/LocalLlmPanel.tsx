"use client";

import { useRef, useState } from "react";
import Markdown from "@/components/Markdown";
import {
  LOCAL_LLM_PRESETS,
  LOCAL_TASKS,
  buildLocalTaskPrompt,
  callBrowserLocalLlm,
  fetchLocalModels,
  loadLocalLlmSettings,
  mixedContentWarning,
  normalizeBrowserLocalUrl,
  saveLocalLlmSettings,
  type LocalLlmSettings,
  type LocalTaskId,
} from "@/lib/localLlm";
import {
  BATCH_MAX_INPUT_CHARS,
  BATCH_TASKS,
  buildBatchPrompt,
  classificationAgreement,
  mergeBatchResults,
  parseClassifyRows,
  splitBulkText,
  type BatchTaskId,
} from "@/lib/batchAi";
import {
  PROMPT_VARIANTS,
  applyVariantToPrompt,
  type PromptVariantId,
} from "@/lib/promptLab";

/**
 * 무료 로컬 LLM 패널.
 * Vercel 서버는 내 PC localhost에 닿지 못하므로, 이 브라우저가 같은
 * 기기의 Ollama·LM Studio·llama.cpp를 직접 호출한다. 설정은 이 기기
 * 브라우저에만 저장되고 동기화·백업에 포함되지 않는다.
 * 결과는 요약·카드·목차 같은 작은 작업의 초안용이며 채점 근거가 아니다.
 */
export default function LocalLlmPanel({
  onUsage,
}: {
  onUsage?: (tokensIn: number, tokensOut: number) => void;
}) {
  const [settings, setSettings] = useState<LocalLlmSettings>(() =>
    typeof window === "undefined"
      ? { presetId: "ollama", baseUrl: "http://localhost:11434", model: "", useForTutor: true }
      : loadLocalLlmSettings(),
  );
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [taskId, setTaskId] = useState<LocalTaskId>("summarize");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [batchTaskId, setBatchTaskId] = useState<BatchTaskId>("classify");
  const [batchInput, setBatchInput] = useState("");
  const [batchOutput, setBatchOutput] = useState("");
  const [batchProgress, setBatchProgress] = useState("");
  const [variant, setVariant] = useState<PromptVariantId>("balanced");
  const [stability, setStability] = useState("");
  const stopRef = useRef(false);

  const preset =
    LOCAL_LLM_PRESETS.find((p) => p.id === settings.presetId) ??
    LOCAL_LLM_PRESETS[0];
  const task = LOCAL_TASKS.find((t) => t.id === taskId) ?? LOCAL_TASKS[0];
  const warning = mixedContentWarning(
    settings.baseUrl,
    typeof window !== "undefined" ? window.location.protocol : "",
  );

  function patch(next: Partial<LocalLlmSettings>) {
    setSettings((prev) => {
      const merged = { ...prev, ...next };
      saveLocalLlmSettings(merged);
      return merged;
    });
  }

  async function testConnection() {
    if (busy) return;
    if (!normalizeBrowserLocalUrl(settings.baseUrl)) {
      setStatus("주소 형식이 올바르지 않습니다. 예: http://localhost:11434");
      return;
    }
    setBusy(true);
    setStatus("연결 확인 중...");
    try {
      const names = await fetchLocalModels(settings.baseUrl);
      setModels(names);
      if (names.length === 0) {
        setStatus(
          "연결은 됐지만 모델 목록이 비어 있습니다. 모델을 먼저 내려받아 불러오세요.",
        );
      } else {
        setStatus(`연결됨. 모델 ${names.length}개를 찾았습니다.`);
        if (!settings.model || !names.includes(settings.model)) {
          patch({ model: names[0] });
        }
      }
    } catch {
      setModels([]);
      setStatus(
        "연결하지 못했습니다. 로컬 LLM이 켜져 있는지, 주소·포트가 맞는지, CORS 허용(Ollama는 OLLAMA_ORIGINS, LM Studio는 Enable CORS)이 됐는지 확인하세요.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function runTask() {
    if (busy || !input.trim()) return;
    setBusy(true);
    setStatus("");
    setOutput("");
    try {
      const outcome = await callBrowserLocalLlm(
        settings,
        applyVariantToPrompt(buildLocalTaskPrompt(taskId, input), variant),
      );
      setOutput(outcome.text);
      onUsage?.(outcome.tokensIn, outcome.tokensOut);
    } catch (e) {
      setStatus(
        e instanceof Error
          ? `${e.message} 연결 테스트부터 확인하세요.`
          : "로컬 LLM 호출에 실패했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }

  const batchTask = BATCH_TASKS.find((t) => t.id === batchTaskId) ?? BATCH_TASKS[0];
  const batchChunks = splitBulkText(batchInput);

  async function runBatch() {
    if (busy || batchChunks.length === 0) return;
    setBusy(true);
    stopRef.current = false;
    setStatus("");
    const results: (string | null)[] = [];
    try {
      for (let i = 0; i < batchChunks.length; i += 1) {
        if (stopRef.current) break;
        setBatchProgress(`조각 ${i + 1}/${batchChunks.length} 처리 중...`);
        try {
          const outcome = await callBrowserLocalLlm(
            settings,
            applyVariantToPrompt(
              buildBatchPrompt(batchTaskId, batchChunks[i], i, batchChunks.length),
              variant,
            ),
          );
          results.push(outcome.text);
          onUsage?.(outcome.tokensIn, outcome.tokensOut);
        } catch {
          results.push(null);
        }
        setBatchOutput(mergeBatchResults(batchTaskId, results));
      }
      const failed = results.filter((r) => !r).length;
      setBatchProgress(
        stopRef.current
          ? `중단했습니다. ${results.length}/${batchChunks.length}조각까지 처리했고 결과는 아래에 남겼습니다.`
          : `완료: ${results.length}조각 처리${failed ? `, 실패 ${failed}조각` : ""}. 결과는 초벌·초안입니다.`,
      );
    } finally {
      setBusy(false);
    }
  }

  /** 같은 첫 조각을 기본/근거 강화 변형으로 분류해 과목 일치율을 잰다. */
  async function runStability() {
    if (busy || batchChunks.length === 0) return;
    setBusy(true);
    setStability("안정성 실험 중... 같은 조각을 두 변형으로 분류합니다.");
    try {
      const chunk = batchChunks[0];
      const base = buildBatchPrompt("classify", chunk, 0, 1);
      const a = await callBrowserLocalLlm(settings, base);
      onUsage?.(a.tokensIn, a.tokensOut);
      const b = await callBrowserLocalLlm(
        settings,
        applyVariantToPrompt(base, "evidence"),
      );
      onUsage?.(b.tokensIn, b.tokensOut);
      const agreement = classificationAgreement(
        parseClassifyRows(a.text),
        parseClassifyRows(b.text),
      );
      setStability(
        agreement
          ? `프롬프트 실험 결과: 비교 ${agreement.compared}건 중 과목 일치 ${agreement.agreed}건 (${Math.round(agreement.ratio * 100)}%). 낮으면 분류를 그대로 믿지 말고 항목을 직접 확인하세요.`
          : "분류 표 형식을 읽지 못해 일치율을 계산하지 못했습니다. 모델이 표 형식을 지키는지 확인하세요.",
      );
    } catch (e) {
      setStability(
        e instanceof Error ? `${e.message} 연결 테스트부터 확인하세요.` : "안정성 실험에 실패했습니다.",
      );
    } finally {
      setBusy(false);
    }
  }

  function downloadBatch() {
    const blob = new Blob([batchOutput], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = batchTaskId === "classify" ? "초벌분류-초안.md" : "문서요약-초안.md";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="card">
      <h3>무료 로컬 LLM (이 기기에서 직접 연결)</h3>
      <p className="muted">
        Ollama·LM Studio·llama.cpp 같은 무료 로컬 LLM을 이 브라우저가 직접
        호출합니다. 배포 서버(Vercel)는 내 PC의 localhost에 닿지 못하므로,
        앱을 연 기기와 같은 PC에서 로컬 LLM이 돌고 있을 때 동작합니다.
        다른 기기에서 쓰려면 https 터널 주소나 자체 호스팅이 필요합니다.
        요약·암기 카드 초안·목차 초안 같은 작은 작업용이며, 결과는 초안이라
        채점 근거로 쓰지 않습니다. 설정은 이 기기에만 저장됩니다.
      </p>
      <div className="row">
        <label>
          종류
          <select
            value={settings.presetId}
            onChange={(e) => {
              const next = LOCAL_LLM_PRESETS.find((p) => p.id === e.target.value);
              patch({
                presetId: e.target.value,
                ...(next && next.baseUrl ? { baseUrl: next.baseUrl } : {}),
              });
              setModels([]);
              setStatus("");
            }}
          >
            {LOCAL_LLM_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          주소
          <input
            value={settings.baseUrl}
            onChange={(e) => patch({ baseUrl: e.target.value })}
            placeholder="http://localhost:11434"
            inputMode="url"
          />
        </label>
        <label>
          모델
          {models.length > 0 ? (
            <select
              value={settings.model}
              onChange={(e) => patch({ model: e.target.value })}
            >
              {models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={settings.model}
              onChange={(e) => patch({ model: e.target.value })}
              placeholder={preset.modelHint}
            />
          )}
        </label>
      </div>
      <p className="muted">{preset.guide}</p>
      {warning && (
        <div className="banner" role="status">
          {warning}
        </div>
      )}
      <div className="row">
        <button className="ghost" disabled={busy} onClick={() => void testConnection()}>
          연결 테스트·모델 불러오기
        </button>
        <label>
          <input
            type="checkbox"
            checked={settings.useForTutor}
            onChange={(e) => patch({ useForTutor: e.target.checked })}
          />{" "}
          튜터 질문에 로컬 LLM 먼저 쓰기
        </label>
      </div>
      {status && (
        <div className="banner" role="status">
          {status}
        </div>
      )}
      <label>
        작은 작업
        <select
          value={taskId}
          onChange={(e) => setTaskId(e.target.value as LocalTaskId)}
        >
          {LOCAL_TASKS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        프롬프트 실험 변형
        <select value={variant} onChange={(e) => setVariant(e.target.value as PromptVariantId)}>
          {PROMPT_VARIANTS.map((v) => (
            <option key={v.id} value={v.id}>{v.label}</option>
          ))}
        </select>
      </label>
      <p className="muted">{PROMPT_VARIANTS.find((v) => v.id === variant)?.description}</p>
      <label>
        입력
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={task.placeholder}
          rows={4}
          maxLength={6000}
        />
      </label>
      <div className="row">
        <button
          className="primary"
          aria-busy={busy}
          disabled={busy || !input.trim() || !settings.model.trim()}
          onClick={() => void runTask()}
        >
          {busy ? "로컬 LLM 실행 중..." : "로컬 LLM으로 실행 (무료)"}
        </button>
        {!settings.model.trim() && (
          <span className="muted">연결 테스트로 모델을 먼저 불러오세요.</span>
        )}
      </div>
      {output && (
        <div aria-live="polite">
          <h4>
            결과 <span className="badge">로컬 LLM 초안</span>
          </h4>
          <Markdown text={output} />
          <p className="muted">
            초안이므로 조문·수치는 원문으로 확인한 뒤 카드·답안에 반영하세요.
          </p>
        </div>
      )}
      <h4>대량 초벌 분류·긴 문서 요약</h4>
      <p className="muted">
        기출·판례를 대량으로 붙여 넣으면 조각으로 나눠 로컬 LLM이 순서대로
        초벌 분류하거나 요약합니다. 결과는 초안이라 과목·단원은 직접 확인한
        뒤 등록하세요. 채점 근거로 쓰지 않습니다.
      </p>
      <label>
        대량 작업
        <select value={batchTaskId} onChange={(e) => setBatchTaskId(e.target.value as BatchTaskId)}>
          {BATCH_TASKS.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </label>
      <label>
        대량 입력
        <textarea
          value={batchInput}
          onChange={(e) => setBatchInput(e.target.value)}
          placeholder={batchTask.placeholder}
          rows={6}
          maxLength={BATCH_MAX_INPUT_CHARS}
        />
      </label>
      <p className="muted">
        {batchInput.length.toLocaleString()}자 · {batchChunks.length}조각으로 나눠 처리합니다.
      </p>
      <div className="row">
        <button
          className="primary"
          aria-busy={busy}
          disabled={busy || batchChunks.length === 0 || !settings.model.trim()}
          onClick={() => void runBatch()}
        >
          대량 처리 실행 (무료)
        </button>
        {busy && (
          <button className="ghost" onClick={() => { stopRef.current = true; }}>
            중단 (처리한 조각은 남김)
          </button>
        )}
        <button
          className="ghost"
          disabled={busy || batchChunks.length === 0 || !settings.model.trim()}
          onClick={() => void runStability()}
        >
          프롬프트 안정성 실험
        </button>
        {batchOutput && (
          <button className="ghost" onClick={downloadBatch}>
            결과 .md 내려받기
          </button>
        )}
      </div>
      {batchProgress && <div className="banner" role="status">{batchProgress}</div>}
      {stability && <div className="banner" role="status">{stability}</div>}
      {batchOutput && (
        <div aria-live="polite">
          <h4>대량 처리 결과 <span className="badge">초벌·초안</span></h4>
          <Markdown text={batchOutput} />
        </div>
      )}
    </div>
  );
}
