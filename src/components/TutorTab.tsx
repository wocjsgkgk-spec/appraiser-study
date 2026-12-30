"use client";

import { useMemo, useState } from "react";
import Markdown from "@/components/Markdown";
import PcSplit from "@/components/PcSplit";
import LocalLlmPanel from "@/components/LocalLlmPanel";
import { buildTutorPrompt, citationWarning, verifyCitations } from "@/lib/tutor";
import {
  buildKnowledgeSnippets,
  selectTutorSnippets,
  snippetKindCounts,
} from "@/lib/batch39";
import {
  callBrowserLocalLlm,
  loadLocalLlmSettings,
} from "@/lib/localLlm";
import type { AppState } from "@/lib/types";
import { runRagBenchmark, type RagBenchmarkResult } from "@/lib/batch44";
import { uid } from "./shared";
import { fetchWithTimeout, FETCH_TIMEOUTS } from "@/lib/batch77";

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
  excerpt?: string;
  tab?: string;
  sourceUrl?: string;
}

const TAB_LABEL: Record<string, string> = {
  law: "법령 탭에서 보기",
  cards: "암기 카드 탭에서 보기",
  quiz: "1차 퀴즈 탭에서 보기",
  essay: "2차 논술 탭에서 보기",
};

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
  go,
}: {
  state: AppState;
  update: (fn: (s: AppState) => AppState) => void;
  /** 배치 66: 인용 목록에서 해당 탭으로 이동 */
  go?: (tab: string) => void;
}) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TutorResult | null>(null);
  const [benchmark, setBenchmark] = useState<RagBenchmarkResult | null>(null);

  // 배치 39: 근거 전체를 쌓는다. 이전에는 300건에서 잘려 2차 문항이 빠졌다.
  const snippets = useMemo(() => buildKnowledgeSnippets(state), [state]);
  const kindCounts = useMemo(() => snippetKindCounts(snippets), [snippets]);

  function recordUsage(provider: string, tokensIn: number, tokensOut: number) {
    update((s) => ({
      ...s,
      usage: [
        ...s.usage,
        {
          id: uid(),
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
    // 전체 근거를 이 기기에서 순위화하고 관련 상위만 쓴다(종류 누락 방지).
    const ranked = selectTutorSnippets(q, snippets);
    const local = loadLocalLlmSettings();
    if (local.useForTutor && local.model.trim()) {
      try {
        const outcome = await callBrowserLocalLlm(
          local,
          buildTutorPrompt(q, ranked),
        );
        const warning = citationWarning(verifyCitations(outcome.text, ranked));
        setResult({
          answer: outcome.text,
          citations: ranked.map((r) => ({
            citation: r.citation,
            kind: r.kind,
            title: r.title,
            meta: r.meta ?? "",
            excerpt: r.excerpt,
            tab: r.tab ?? "",
            sourceUrl: r.sourceUrl ?? "",
          })),
          usage: {
            provider: "local",
            tokensIn: outcome.tokensIn,
            tokensOut: outcome.tokensOut,
          },
          note: `이 기기의 로컬 LLM이 등록 자료를 근거로 답했습니다. 초안이므로 조문은 원문으로 확인하세요.${warning ? ` ${warning}` : ""}`,
        });
        recordUsage("local", outcome.tokensIn, outcome.tokensOut);
        setBusy(false);
        return;
      } catch {
        // 로컬 LLM이 꺼져 있으면 아래 서버 경로로 조용히 대체한다.
      }
    }
    try {
      const res = await fetchWithTimeout("/api/tutor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, snippets: ranked }),
      }, FETCH_TIMEOUTS.grade);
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
        없다고 말하고, 답변에는 출처 번호가 붙습니다. 질문 아래 접이식에서
        무료 로컬 LLM(Ollama 등)을 연결하면 이 기기에서 과금 없이 먼저
        답하고, 실패하면 연결된 AI나 등록 자료 검색으로 동작합니다.
      </p>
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
          <span className="muted">근거 자료 {snippets.length}건 (조문 {kindCounts["조문"]} · 카드 {kindCounts["암기 카드"]} · 1차 {kindCounts["1차 문제"]} · 2차 {kindCounts["2차 문제"]})</span>
        </div>
        {error && (
          <div className="banner danger" role="alert">
            {error}
          </div>
        )}
      </div>
      <details className="today-group motion-resize">
        <summary>
          <span>RAG 프롬프트 품질 벤치마크</span>
          <span className="muted">모델 호출 없음 · 근거/출처/축 분리 자동 점검</span>
        </summary>
        <div className="card">
          <p className="muted">
            과목별 probe 질문 10개로 프롬프트 변형 3종(기본·근거 강화·간결)을
            비교합니다. 등록 자료 검색과 추출형 답변만 쓰므로 과금이 없고,
            결과는 채점 근거가 아닌 프롬프트 점검용입니다.
          </p>
          <button type="button" className="primary" onClick={() => setBenchmark(runRagBenchmark(snippets))}>
            벤치마크 실행
          </button>
          {benchmark && (
            <div aria-live="polite">
              <p>
                가장 높은 변형: <strong>{benchmark.variants.find((v) => v.id === benchmark.bestVariantId)?.label}</strong>
              </p>
              <div className="table-scroll">
                <table>
                  <thead><tr><th>변형</th><th>점수</th><th>미통과 기준</th></tr></thead>
                  <tbody>
                    {benchmark.variants.map((v) => (
                      <tr key={v.id}>
                        <td>{v.label}</td>
                        <td>{v.score}점</td>
                        <td>{v.criteria.filter((c) => !c.pass).map((c) => c.label).join(", ") || "없음"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted">
                종류별 인용 분포: {Object.entries(benchmark.citationKindCounts)
                  .map(([kind, n]) => `${kind} ${n}건`).join(" · ") || "없음"}
              </p>
              <ul>
                {benchmark.probes.map((probe) => (
                  <li key={probe.question}>
                    {probe.question} — 근거 {probe.rankedCount}건
                    {probe.kinds.length > 0 ? ` (${probe.kinds.join("·")})` : ""},
                    인용 커버리지 {probe.citationCoverage}%
                  </li>
                ))}
              </ul>
              <p className="muted">{benchmark.note}</p>
            </div>
          )}
        </div>
      </details>
      <details className="today-group motion-resize">
        <summary>
          <span>무료 로컬 LLM 연결 · 작은 작업</span>
          <span className="muted">이 기기에서 직접 연결, 결과는 초안</span>
        </summary>
      <LocalLlmPanel
        onUsage={(tokensIn, tokensOut) =>
          recordUsage("local", tokensIn, tokensOut)
        }
      />
      </details>
      {result && (
        <PcSplit
          storageKey="tutor-answer"
          leftLabel="튜터 답변"
          rightLabel="근거 자료"
          left={(
            <div className="card" aria-live="polite">
              <h3>
                답변{" "}
                <span className="badge">
                  {PROVIDER_LABEL[result.usage.provider] ?? result.usage.provider}
                </span>
              </h3>
              {result.note && <p className="muted">{result.note}</p>}
              <Markdown text={result.answer} />
            </div>
          )}
          right={result.citations.length > 0 ? (
            <div className="card">
              <h4>근거 자료</h4>
              <ul className="citation-list">
                {result.citations.map((c) => (
                  <li key={c.citation}>
                    <div>
                      [{c.citation}] {c.title} ({c.kind}
                      {c.meta ? ` · ${c.meta}` : ""})
                    </div>
                    {c.excerpt && <p className="muted citation-excerpt">{c.excerpt}</p>}
                    <div className="row">
                      {c.tab && go && (
                        <button type="button" className="ghost" onClick={() => go(c.tab!)}>
                          {TAB_LABEL[c.tab] ?? "해당 탭에서 보기"}
                        </button>
                      )}
                      {c.sourceUrl && (
                        <a className="source-link" href={c.sourceUrl} target="_blank" rel="noreferrer">
                          원문 출처 열기
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        />
      )}
    </section>
  );
}
