"use client";

import { useState } from "react";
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
        buildLocalTaskPrompt(taskId, input),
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
    </div>
  );
}
