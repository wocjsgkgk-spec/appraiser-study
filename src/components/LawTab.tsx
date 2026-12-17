"use client";

import { useMemo, useRef, useState } from "react";
import { todayKey } from "@/lib/cards";
import {
  clozeToCard,
  gradeCloze,
  makeCloze,
  type ClozeGrade,
} from "@/lib/cloze";
import type { AppState, Statute } from "@/lib/types";
import { uid, type Updater } from "./shared";

interface LawHit {
  lawName: string;
  lawId: string;
  promulgatedAt: string;
  effectiveAt: string;
  sourceUrl: string;
}

export default function LawTab({
  state,
  update,
}: {
  state: AppState;
  update: Updater;
}) {
  const [query, setQuery] = useState("감정평가 및 감정평가사에 관한 법률");
  const [hits, setHits] = useState<LawHit[]>([]);
  const [message, setMessage] = useState("");
  const [clozeId, setClozeId] = useState<string | null>(null);
  const [form, setForm] = useState({
    lawName: "",
    article: "",
    body: "",
    promulgatedAt: "",
    effectiveAt: "",
    revisedAt: "",
    sourceUrl: "https://www.law.go.kr",
  });

  async function search() {
    setMessage("조회 중...");
    try {
      const res = await fetch(`/api/law?query=${encodeURIComponent(query)}`);
      const data = (await res.json()) as { hits?: LawHit[]; error?: string };
      if (!res.ok) {
        setHits([]);
        setMessage(data.error ?? "조회 실패");
        return;
      }
      setHits(data.hits ?? []);
      setMessage(data.hits?.length ? "" : "검색 결과가 없습니다.");
    } catch {
      setMessage("조회 중 오류가 발생했습니다.");
    }
  }

  function addStatute() {
    if (!form.lawName.trim() || !form.article.trim() || !form.body.trim()) return;
    update((s) => ({
      ...s,
      statutes: [
        ...s.statutes,
        {
          id: uid(),
          lawName: form.lawName.trim(),
          article: form.article.trim(),
          body: form.body.trim(),
          promulgatedAt: form.promulgatedAt,
          effectiveAt: form.effectiveAt,
          revisedAt: form.revisedAt,
          sourceUrl: form.sourceUrl.trim(),
          checkedAt: todayKey(),
          needsCheck: false,
        },
      ],
    }));
    setForm({ ...form, article: "", body: "" });
  }

  function markChecked(id: string) {
    update((s) => ({
      ...s,
      statutes: s.statutes.map((st) =>
        st.id === id ? { ...st, checkedAt: todayKey(), needsCheck: false } : st,
      ),
    }));
  }

  function toCard(id: string) {
    const st = state.statutes.find((x) => x.id === id);
    if (!st) return;
    if (state.cards.some((c) => c.front === `${st.lawName} ${st.article}의 내용은?`)) {
      setMessage("이미 이 조문의 암기 카드가 있습니다.");
      return;
    }
    update((s) => ({
      ...s,
      cards: [
        ...s.cards,
        {
          id: uid(),
          front: `${st.lawName} ${st.article}의 내용은?`,
          back: st.body,
          kind: "법규 조문",
          intervalDays: 1,
          dueDate: todayKey(),
          reviews: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setMessage("암기 카드로 만들었습니다. 암기 카드 탭에서 복습하세요.");
  }

  return (
    <section className="tab-section">
      <h2>법령 조문</h2>
      <div className="card">
        <h3>국가법령정보 API 조회</h3>
        <p className="muted">
          환경변수 LAW_API_OC가 설정돼 있어야 조회됩니다. 갱신 절차는 README를 보세요.
        </p>
        <div className="row">
          <input
            style={{ flex: 1, minWidth: 220 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="primary" onClick={search}>법령 검색</button>
        </div>
        {message && <div className="banner" role="status">{message}</div>}
        {hits.map((h) => (
          <p key={h.lawId || h.lawName}>
            <a href={h.sourceUrl} target="_blank" rel="noreferrer">{h.lawName}</a>{" "}
            <span className="muted">
              공포 {h.promulgatedAt || "-"} · 시행 {h.effectiveAt || "-"}
            </span>
          </p>
        ))}
      </div>

      {state.statutes.map((st) => (
        <div key={st.id} className="card">
          <div className="row">
            <strong>{st.lawName} {st.article}</strong>
            {st.needsCheck && <span className="badge danger">원문 확인 필요</span>}
          </div>
          <p style={{ whiteSpace: "pre-wrap" }}>{st.body}</p>
          <p className="muted">
            공포일 {st.promulgatedAt || "미확인"} · 시행일 {st.effectiveAt || "미확인"} ·
            개정일 {st.revisedAt || "미확인"} · 마지막 확인일 {st.checkedAt || "없음"}
            <br />
            출처:{" "}
            <a href={st.sourceUrl} target="_blank" rel="noreferrer">{st.sourceUrl}</a>
          </p>
          <div className="row">
            <button className="ghost" onClick={() => markChecked(st.id)}>
              오늘 원문 확인함으로 표시
            </button>
            <button className="ghost" onClick={() => toCard(st.id)}>
              암기 카드로 만들기
            </button>
            <button
              className="ghost"
              aria-expanded={clozeId === st.id}
              onClick={() => setClozeId(clozeId === st.id ? null : st.id)}
            >
              {clozeId === st.id ? "빈칸 학습 닫기" : "빈칸 학습"}
            </button>
            <button
              className="ghost"
              onClick={() => {
                if (!window.confirm("이 조문을 삭제할까요? 만든 암기 카드는 남습니다.")) return;
                update((s) => ({ ...s, statutes: s.statutes.filter((x) => x.id !== st.id) }));
                if (clozeId === st.id) setClozeId(null);
              }}
            >
              조문 삭제
            </button>
          </div>
          {clozeId === st.id && (
            <ClozePanel statute={st} update={update} onMessage={setMessage} existingFronts={state.cards.map((c) => c.front)} />
          )}
        </div>
      ))}

      <div className="card">
        <h3>조문 직접 등록</h3>
        <label>법령명</label>
        <input value={form.lawName} onChange={(e) => setForm({ ...form, lawName: e.target.value })} />
        <label>조문 (예: 제2조(정의))</label>
        <input value={form.article} onChange={(e) => setForm({ ...form, article: e.target.value })} />
        <label>본문</label>
        <textarea rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <div className="row">
          <div style={{ flex: 1 }}>
            <label>공포일</label>
            <input type="date" value={form.promulgatedAt} onChange={(e) => setForm({ ...form, promulgatedAt: e.target.value })} />
          </div>
          <div style={{ flex: 1 }}>
            <label>시행일</label>
            <input type="date" value={form.effectiveAt} onChange={(e) => setForm({ ...form, effectiveAt: e.target.value })} />
          </div>
          <div style={{ flex: 1 }}>
            <label>개정일</label>
            <input type="date" value={form.revisedAt} onChange={(e) => setForm({ ...form, revisedAt: e.target.value })} />
          </div>
        </div>
        <label>출처 URL</label>
        <input value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} />
        <p><button className="primary" onClick={addStatute}>조문 등록</button></p>
      </div>
    </section>
  );
}


/** 조문 본문 핵심어를 빈칸으로 만들어 맞히는 학습 패널 */
function ClozePanel({
  statute,
  update,
  onMessage,
  existingFronts,
}: {
  statute: Statute;
  update: Updater;
  onMessage: (message: string) => void;
  existingFronts: string[];
}) {
  const [blankCount, setBlankCount] = useState(5);
  const [seed, setSeed] = useState(1);
  const [inputs, setInputs] = useState<string[]>([]);
  const [grade, setGrade] = useState<ClozeGrade | null>(null);
  const [showAnswers, setShowAnswers] = useState(false);
  const recordedSeed = useRef<string>("");

  const exercise = useMemo(
    () => makeCloze(statute.body, blankCount, seed),
    [statute.body, blankCount, seed],
  );

  function regenerate(nextCount = blankCount) {
    setBlankCount(nextCount);
    setSeed((s) => s + 1);
    setInputs([]);
    setGrade(null);
    setShowAnswers(false);
  }

  function check() {
    const result = gradeCloze(exercise, inputs);
    setGrade(result);
    const key = `${statute.id}-${seed}-${blankCount}`;
    if (recordedSeed.current !== key) {
      recordedSeed.current = key;
      update((s) => ({
        ...s,
        clozeAttempts: [
          ...(s.clozeAttempts ?? []),
          {
            id: uid(),
            at: new Date().toISOString(),
            statuteId: statute.id,
            correct: result.correct,
            total: result.total,
          },
        ],
      }));
    }
  }

  function toCard() {
    const card = clozeToCard(statute.lawName, statute.article, exercise);
    if (existingFronts.includes(card.front)) {
      onMessage("이미 같은 빈칸 조문 카드가 있습니다. 다른 빈칸으로 생성하면 새 카드를 만들 수 있습니다.");
      return;
    }
    update((s) => ({
      ...s,
      cards: [
        ...s.cards,
        {
          id: uid(),
          front: card.front,
          back: card.back,
          kind: "법규 조문",
          intervalDays: 1,
          dueDate: todayKey(),
          reviews: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    onMessage("빈칸 조문을 암기 카드로 만들었습니다. 암기 카드 탭에서 복습하세요.");
  }

  if (exercise.blanks.length === 0) {
    return (
      <div className="banner">
        이 조문 본문에서는 빈칸으로 만들 핵심어를 찾지 못했습니다. 본문을 더
        길게 등록하면 빈칸 학습을 할 수 있습니다.
      </div>
    );
  }

  return (
    <div className="card card-accent">
      <h3>빈칸 학습 — 핵심어를 맞혀 보세요</h3>
      {statute.needsCheck && (
        <p className="muted">
          이 조문은 요약이라 원문 확인이 필요합니다. 빈칸 답도 원문으로
          대조하세요.
        </p>
      )}
      <div className="row">
        <select
          style={{ maxWidth: 160 }}
          value={blankCount}
          onChange={(e) => regenerate(Number(e.target.value))}
          aria-label="빈칸 수"
        >
          {[3, 5, 8].map((n) => (
            <option key={n} value={n}>
              빈칸 {n}개
            </option>
          ))}
        </select>
        <button className="ghost" onClick={() => regenerate()}>
          다른 빈칸으로 다시 생성
        </button>
      </div>
      <p style={{ whiteSpace: "pre-wrap", fontSize: 15 }}>{exercise.maskedText}</p>
      {exercise.blanks.map((blank, i) => (
        <div key={blank.index}>
          <label>
            빈칸 ({i + 1})
            {grade &&
              (grade.results[i] ? (
                <span className="badge good">정답</span>
              ) : (
                <span className="badge danger">틀림 — 정답: {blank.answer}</span>
              ))}
          </label>
          <input
            value={inputs[i] ?? ""}
            onChange={(e) => {
              const next = [...inputs];
              next[i] = e.target.value;
              setInputs(next);
            }}
            placeholder="핵심어 입력"
            aria-label={`빈칸 ${i + 1} 답`}
          />
        </div>
      ))}
      {grade && (
        <div className="banner">
          {grade.correct} / {grade.total}개 정답
          {grade.wrongAnswers.length > 0 &&
            ` — 틀린 핵심어: ${grade.wrongAnswers.join(", ")}`}
        </div>
      )}
      {showAnswers && (
        <p className="muted" style={{ whiteSpace: "pre-wrap" }}>
          정답:{" "}
          {exercise.blanks.map((b) => `(${b.index + 1}) ${b.answer}`).join(" · ")}
          {"\n"}원문: {exercise.originalText}
        </p>
      )}
      <div className="row">
        <button className="primary" onClick={check}>
          정답 확인
        </button>
        <button className="ghost" onClick={() => setShowAnswers((v) => !v)}>
          {showAnswers ? "정답 숨기기" : "정답 보기"}
        </button>
        <button className="ghost" onClick={toCard}>
          빈칸 조문 암기 카드로 만들기
        </button>
      </div>
    </div>
  );
}
