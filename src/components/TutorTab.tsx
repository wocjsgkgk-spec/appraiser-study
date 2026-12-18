"use client";

import { useMemo, useState } from "react";
import Markdown from "@/components/Markdown";
import LocalLlmPanel from "@/components/LocalLlmPanel";
import {
  buildTutorPrompt,
  rankSnippets,
  type KnowledgeSnippet,
} from "@/lib/tutor";
import {
  callBrowserLocalLlm,
  loadLocalLlmSettings,
} from "@/lib/localLlm";
import type { AppState } from "@/lib/types";

/**
 * AI 튜터: 등록된 조문·카드·문제를 근거로 질문에 답한다.
 * LangBot의 지식베이스 대화 개념을 이 앱 안에 맞게 재구현한 화면이며,
 * 외부 채팅 플랫폼으로 데이터를 보내지 않는다.
 */

interface Citation {
  citation: string;
  kind: string;
  title: string;
  meta: string;
}

interface TutorResult {
  answer: string;
  citations: Citation[];
  usage: { provider: string; tokensIn: number; tokensOut: number };
  note?: string;
}

const PROVIDER_LABEL: Record<string, string> = {
  local: "로컬 AI",
  gemini: "Gemini",
  anthropic: "Anthropic",
  openai: "OpenAI",
  extractive: "등록 자료 검색",
};

export default function TutorTab({
  state,
  update,
}: {
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
}) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TutorResult | null>(null);

  const snippets = useMemo<KnowledgeSnippet[]>(() => {
    const list: KnowledgeSnippet[] = [];
    for (const s of state.statutes) {
      list.push({
        id: s.id,
        kind: "조문",
        title: `${s.lawName} ${s.article}`,
        body: s.body,
        meta: s.revisedAt ? `개정일 ${s.revisedAt}` : undefined,
      });
    }
    for (const c of state.cards) {
      list.push({ id: c.id, kind: "암기 카드", title: c.front, body: c.back });
    }
    for (const q of state.questions) {
      list.push({
        id: q.id,
        kind: "1차 문제",
        title: `${q.subject} 문제`,
        body: `${q.stem}\n해설: ${q.explanation}`,
      });
    }
    for (const e of state.essays) {
      list.push({
        id: e.id,
        kind: "2차 문제",
        title: e.title,
        body: `${e.prompt}${e.modelAnswer ? `\n모범답안: ${e.modelAnswer}` : ""}`,
      });
    }
    return list.slice(0, 300);
  }, [state]);

  function recordUsage(provider: string, tokensIn: number, tokensOut: number) {
    update((s) => ({
      ...s,
      usage: [
        ...s.usage,
        {
          id: `usage-${Date.now()}`,
          at: new Date().toISOString(),
          provider,
          tokensIn,
          tokensOut,
        },
      ],
    }));
  }

  async function ask() {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setError("");
    // 무료 로컬 LLM이 설정돼 있으면 브라우저가 직접 먼저 시도한다.
    // 근거 자료 순위화와 출처 규칙은 서버 튜터와 동일하게 유지하고,
    // 실패하면 기존 서버 경로(연결된 AI·등록 자료 검색)로 넘어간다.
    const local = loadLocalLlmSettings();
    if (local.useForTutor && local.model.trim()) {
      try {
        const ranked = rankSnippets(q, snippets);
        const outcome = await callBrowserLocalLlm(
          local,
          buildTutorPrompt(q, ranked),
        );
        setResult({
          answer: outcome.text,
          citations: ranked.map((r) => ({
            citation: r.citation,
            kind: r.kind,
            title: r.title,
            meta: r.meta ?? "",
          })),
          usage: {
            provider: "local",
            tokensIn: outcome.tokensIn,
            tokensOut: outcome.tokensOut,
          },
          note: "이 기기의 로컬 LLM이 등록 자료를 근거로 답했습니다. 초안이므로 조문은 원문으로 확인하세요.",
        });
        recordUsage("local", outcome.tokensIn, outcome.tokensOut);
        setBusy(false);
        return;
      } catch {
        // 로컬 LLM이 꺼져 있으면 아래 서버 경로로 조용히 대체한다.
      }
    }
    try {
      const res = await fetch("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, snippets }),
      });
      const data = (await res.json().catch(() => null)) as
        | (TutorResult & { error?: string })
        | null;
      if (!res.ok || !data) {
        setError(data?.error ?? "튜터 응답을 받지 못했습니다.");
        return;
      }
      setResult(data);
      if (data.usage.provider !== "extractive") {
        recordUsage(data.usage.provider, data.usage.tokensIn, data.usage.tokensOut);
      }
    } catch {
      setError("네트워크 오류로 튜터에 닿지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="tab-section" aria-label="AI 튜터">
      <h2>AI 튜터</h2>
      <p className="muted">
        등록한 조문·암기 카드·문제를 근거로 답합니다. 근거 자료가 없으면
        없다고 말하고, 답변에는 출처 번호가 붙습니다. 아래에서 무료 로컬
        LLM(Ollama 등)을 연결하면 이 기기에서 과금 없이 먼저 답하고,
        실패하면 연결된 AI나 등록 자료 검색으로 동작합니다.
      </p>
      <LocalLlmPanel
        onUsage={(tokensIn, tokensOut) =>
          recordUsage("local", tokensIn, tokensOut)
        }
      />
      <div className="card">
        <label>
          질문
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="예: 공시지가기준법에서 그 밖의 요인 보정은 언제 적용하나요?"
            rows={3}
            maxLength={1000}
          />
        </label>
        <div className="row">
          <button className="primary" aria-busy={busy} onClick={() => void ask()} disabled={busy || !question.trim()}>
            {busy ? "답변 중..." : "질문하기"}
          </button>
          <span className="muted">근거 자료 {snippets.length}건 등록됨</span>
        </div>
        {error && (
          <div className="banner danger" role="alert">
            {error}
          </div>
        )}
      </div>
      {result && (
        <div className="card" aria-live="polite">
          <h3>
            답변{" "}
            <span className="badge">
              {PROVIDER_LABEL[result.usage.provider] ?? result.usage.provider}
            </span>
          </h3>
          {result.note && <p className="muted">{result.note}</p>}
          <Markdown text={result.answer} />
          {result.citations.length > 0 && (
            <>
              <h4>근거 자료</h4>
              <ul>
                {result.citations.map((c) => (
                  <li key={c.citation}>
                    [{c.citation}] {c.title} ({c.kind}
                    {c.meta ? ` · ${c.meta}` : ""})
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
