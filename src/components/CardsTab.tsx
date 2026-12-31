"use client";

import { speechText } from "@/lib/batch23";
import { Fragment, useEffect, useMemo, useState } from "react";
import { dueCards, editCard, isSuspendedCard, reviewCard, suspendCard, todayKey, unsuspendCard } from "@/lib/cards";
import { leechCards } from "@/lib/ops";
import { ratingPreviews, reviewProgress } from "@/lib/batch29";
import type { AppState, CardRating } from "@/lib/types";
import { uid, type Updater } from "./shared";
import { addPackTombstone, type SearchTarget } from "@/lib/batch48";
import { loadTabWorkState, saveTabWorkState } from "@/lib/batch72";
import { loadFormDraft } from "@/lib/batch73";
import { useFormDraftSaver } from "./useFormDraft";

export default function CardsTab({
  state,
  update,
  searchTarget,
}: {
  state: AppState;
  update: Updater;
  searchTarget?: SearchTarget | null;
}) {
  const today = todayKey();
  const due = dueCards(state.cards, today);
  const [restoredCards] = useState(() => loadTabWorkState().cards);
  const [index, setIndex] = useState(restoredCards?.index ?? 0);
  const [flipped, setFlipped] = useState(false);
  const [reviewed, setReviewed] = useState(0);
  const [restoredForm] = useState(() => loadFormDraft("card"));
  const parseCardForm = (fields: Record<string, unknown>) => ({
    front: typeof fields.front === "string" ? fields.front : "",
    back: typeof fields.back === "string" ? fields.back : "",
    kind: typeof fields.kind === "string" && fields.kind ? fields.kind : "법규 조문",
  });
  const [form, setForm] = useState(() => parseCardForm(restoredForm?.fields ?? {}));
  const { conflictBanner: formConflictBanner, clearDraft: clearFormDraftGuarded } = useFormDraftSaver({
    kind: "card",
    fields: { ...form },
    meaningful: Boolean(form.front.trim() || form.back.trim()),
    restoredSavedAt: restoredForm?.savedAt ?? "",
    applyStored: (draft) => setForm(parseCardForm(draft.fields)),
  });
  const [listQuery, setListQuery] = useState(restoredCards?.listQuery ?? "");
  const [listKind, setListKind] = useState(restoredCards?.listKind ?? "전체");
  const [listLimit, setListLimit] = useState(30);
  // 배치 70: 목록 인라인 편집. FSRS 상태는 editCard가 그대로 유지한다.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ front: "", back: "", kind: "" });
  const suspendedCount = state.cards.filter(isSuspendedCard).length;
  // 등록 종류는 공개 팩 종류(경제학원론 등)까지 포함하고, 실제 카드에 있는
  // 종류도 빠뜨리지 않는다(배치 36).
  const kindOptions = useMemo(() => {
    const base = ["법규 조문", "이론 키워드", "계산 공식", "용어 정의", "시험 제도",
      "민법", "감정평가관계법규", "경제학원론", "부동산학원론", "회계학"];
    for (const c of state.cards) if (!base.includes(c.kind)) base.push(c.kind);
    return base;
  }, [state.cards]);
  const visibleCards = useMemo(() => {
    const q = listQuery.trim().toLowerCase();
    return state.cards.filter((c) =>
      (listKind === "전체" || c.kind === listKind) &&
      (!q || c.front.toLowerCase().includes(q) || c.back.toLowerCase().includes(q)));
  }, [state.cards, listQuery, listKind]);
  const current = due[Math.min(index, Math.max(0, due.length - 1))];
  const [highlightId, setHighlightId] = useState<string | null>(null);
  // 배치 48: 검색 결과에서 오면 목록에서 그 카드만 남기고 강조·스크롤한다.
  const [seenTargetNonce, setSeenTargetNonce] = useState(0);
  if (searchTarget && searchTarget.tab === "cards" && seenTargetNonce !== searchTarget.nonce) {
    setSeenTargetNonce(searchTarget.nonce);
    const card = state.cards.find((c) => c.id === searchTarget.id);
    if (card) {
      setListKind("전체");
      setListQuery(card.front.slice(0, 40));
      setListLimit(30);
      setHighlightId(card.id);
    }
  }
  useEffect(() => {
    saveTabWorkState({ cards: { listQuery, listKind, index } });
  }, [listQuery, listKind, index]);
  useEffect(() => {
    if (!highlightId) return;
    const t = setTimeout(() => {
      document.getElementById(`card-row-${highlightId}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 80);
    return () => clearTimeout(t);
  }, [highlightId]);

  function rate(rating: CardRating) {
    if (!current) return;
    update((s) => ({
      ...s,
      cards: s.cards.map((c) => (c.id === current.id ? reviewCard(c, rating, today) : c)),
    }));
    setFlipped(false);
    setIndex(0);
    setReviewed((n) => n + 1);
  }

  // 키보드: F 뒤집기, 뒷면에서 1 모름·2 애매·3 앎 (입력 중에는 무시, 배치 29)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey || !current) return;
      if (e.key.toLowerCase() === "f") setFlipped((v) => !v);
      else if (flipped && e.key === "1") rate("unknown");
      else if (flipped && e.key === "2") rate("vague");
      else if (flipped && e.key === "3") rate("known");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // rate는 current·today에만 의존한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, flipped, today]);

  function saveEdit(id: string) {
    const target = state.cards.find((c) => c.id === id);
    if (!target || !editCard(target, editForm)) return; // 빈 앞면·뒷면·종류는 저장하지 않는다
    update((s) => ({
      ...s,
      cards: s.cards.map((c) => (c.id === id ? (editCard(c, editForm) ?? c) : c)),
    }));
    setEditingId(null);
    setFlipped(false);
  }

  function toggleSuspend(id: string) {
    update((s) => ({
      ...s,
      cards: s.cards.map((c) =>
        c.id === id ? (isSuspendedCard(c) ? unsuspendCard(c, today) : suspendCard(c)) : c,
      ),
    }));
    setFlipped(false);
    setIndex(0);
  }

  function addCard() {
    if (!form.front.trim() || !form.back.trim()) return;
    update((s) => ({
      ...s,
      cards: [
        ...s.cards,
        {
          id: uid(),
          front: form.front.trim(),
          back: form.back.trim(),
          kind: form.kind,
          intervalDays: 1,
          dueDate: today,
          reviews: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    clearFormDraftGuarded();
    setForm({ ...form, front: "", back: "" });
  }

  return (
    <section className="tab-section">
      <h2>암기 카드</h2>
      {formConflictBanner}
      <p className="muted">
        전체 {state.cards.length}장 · 오늘 복습 {due.length}장 남음
        {suspendedCount > 0 ? ` · 유예 ${suspendedCount}장(복습 큐 제외)` : ""}
        {reviewed > 0 ? ` · 이번 세션 ${reviewed}장 완료` : ""} · FSRS 간격 반복 적용
      </p>
      {(reviewed > 0 || due.length > 0) && (
        <div className="review-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={reviewProgress(reviewed, due.length)}
          aria-label={`오늘 카드 복습 진행률 ${reviewProgress(reviewed, due.length)}%`}>
          <span style={{ width: `${reviewProgress(reviewed, due.length)}%` }} />
        </div>
      )}
      {current ? (
        <div className="card">
          <span className="badge">{current.kind}</span>{" "}
          <span className="muted">복습 {current.reviews}회 · 간격 {current.intervalDays}일</span>
          <button
            type="button"
            className="flip-card"
            onClick={() => setFlipped((v) => !v)}
            aria-pressed={flipped}
            aria-label={`${flipped ? "카드 뒷면" : "카드 앞면"}: ${flipped ? current.back : current.front}. 누르면 ${flipped ? "앞면" : "뒷면"}`}
          >
            {flipped ? current.back : current.front}
          </button>
          <p className="muted" style={{ textAlign: "center" }}>
            카드를 누르거나 F 키로 뒤집습니다 ({flipped ? "뒷면" : "앞면"})
            {flipped ? " · 1 모름 · 2 애매 · 3 앎" : ""}
          </p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button type="button" className="ghost" aria-label="카드 읽어주기"
              onClick={() => {
                try {
                  window.speechSynthesis.cancel();
                  const u = new SpeechSynthesisUtterance(speechText(flipped ? current.back : current.front));
                  u.lang = "ko-KR";
                  window.speechSynthesis.speak(u);
                } catch { /* 음성 미지원 브라우저는 무시 */ }
              }}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" style={{ verticalAlign: "-3px", marginRight: 4 }}>
                  <path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9.5 9.5 0 0 1 0 13" />
                </svg>
                읽어주기</button>
            <button type="button" className="ghost" aria-label="읽어주기 멈춤"
              onClick={() => { try { window.speechSynthesis.cancel(); } catch { /* 무시 */ } }}>멈춤</button>
          </div>
          {flipped && (
            <div className="row" style={{ justifyContent: "center" }}>
              {ratingPreviews(current, today).map((p) => (
                <button key={p.rating} type="button"
                  className={p.rating === "known" ? "primary rate-known" : `ghost rate-${p.rating}`}
                  aria-label={`${p.label}, 다음 복습 ${p.dueLabel} (${p.dueDate})`}
                  onClick={() => rate(p.rating)}>
                  {p.label} <span className="rate-due">· {p.dueLabel}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {reviewed > 0
            ? `오늘 복습을 마쳤습니다. 이번 세션에서 ${reviewed}장을 복습했습니다.`
            : "오늘 복습할 카드가 없습니다. 아래에서 새 카드를 등록하세요."}
        </div>
      )}

      <details className="today-group" open={Boolean(restoredForm)}>
        <summary>
          <span>카드 등록</span>
          <span className="muted">새 암기 카드 추가</span>
        </summary>
      <div className="card" style={{ marginTop: 12 }}>
        <label htmlFor="card-form-kind">종류</label>
        <select id="card-form-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
          {kindOptions.map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
        <label htmlFor="card-form-front">앞면 (질문)</label>
        <textarea id="card-form-front" rows={2} maxLength={5000} value={form.front} onChange={(e) => setForm({ ...form, front: e.target.value })} />
        <label htmlFor="card-form-back">뒷면 (답)</label>
        <textarea id="card-form-back" rows={2} maxLength={10000} value={form.back} onChange={(e) => setForm({ ...form, back: e.target.value })} />
        <p><button className="primary" onClick={addCard}>등록</button></p>
      </div>
      </details>

      {leechCards(state.cards).length > 0 && (
        <div className="card card-accent">
          <h3>자주 잊는 카드 {leechCards(state.cards).length}장</h3>
          <p className="muted">여러 번 잊어버린 카드입니다. 앞면을 더 쉽게 쪼개거나 예시를 붙여 다시 등록하면 기억에 남습니다.</p>
          <ul>{leechCards(state.cards).map((c) => <li key={c.id}>{c.front} <span className="muted">({c.kind} · 잊음 {c.fsrs?.lapses ?? 0}회)</span></li>)}</ul>
        </div>
      )}
      {/* 카드 목록은 접어 둔다(배치 36). 팩 카드가 늘면서 목록 전체 렌더링이
          모바일 페이지 높이를 9,000px 넘게 만들었다. 검색·종류 필터와
          30행씩 더 보기로 필요한 카드만 펼친다. */}
      <details className="today-group">
        <summary>
          <span>카드 목록</span>
          <span className="muted">전체 {state.cards.length}장 · 검색·종류별 보기</span>
        </summary>
        <div className="row" style={{ marginTop: 12 }}>
          <input
            value={listQuery}
            onChange={(e) => { setListQuery(e.target.value); setListLimit(30); }}
            placeholder="카드 검색 (앞면·뒷면)"
            aria-label="카드 검색"
            style={{ flex: 1, minWidth: 180 }}
          />
          <select
            value={listKind}
            onChange={(e) => { setListKind(e.target.value); setListLimit(30); }}
            aria-label="카드 종류 필터"
          >
            <option value="전체">전체 종류</option>
            {/* 배치 64: 카드 0장인 종류는 필터에서 숨기고 장수를 병기한다. */}
            {kindOptions
              .map((k) => ({ kind: k, count: state.cards.filter((c) => c.kind === k).length }))
              .filter((x) => x.count > 0)
              .map((x) => (
                <option key={x.kind} value={x.kind}>{x.kind} ({x.count}장)</option>
              ))}
          </select>
          <span className="muted" role="status">{visibleCards.length}장</span>
        </div>
        <div className="card" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr><th>앞면</th><th>종류</th><th>다음 복습일</th><th>간격</th><th></th></tr>
            </thead>
            <tbody>
              {visibleCards.slice(0, listLimit).map((c) => {
                const suspended = isSuspendedCard(c);
                return (
                <Fragment key={c.id}>
                <tr id={`card-row-${c.id}`} className={c.id === highlightId ? "search-highlight" : undefined}>
                  <td>{c.front}{suspended && <> <span className="badge">유예 중</span></>}</td>
                  <td>{c.kind}</td>
                  <td>{suspended ? "유예 중" : c.dueDate}</td>
                  <td>{c.intervalDays}일</td>
                  <td>
                    <button
                      type="button"
                      className="ghost"
                      aria-label={`카드 편집: ${c.front.slice(0, 30)}`}
                      aria-expanded={editingId === c.id}
                      onClick={() => {
                        if (editingId === c.id) { setEditingId(null); return; }
                        setEditingId(c.id);
                        setEditForm({ front: c.front, back: c.back, kind: c.kind });
                      }}
                    >
                      편집
                    </button>{" "}
                    <button
                      type="button"
                      className="ghost"
                      aria-label={`${suspended ? "카드 유예 해제" : "카드 유예"}: ${c.front.slice(0, 30)}`}
                      aria-pressed={suspended}
                      onClick={() => toggleSuspend(c.id)}
                    >
                      {suspended ? "유예 해제" : "유예"}
                    </button>{" "}
                    <button
                      className="ghost"
                      aria-label={`카드 삭제: ${c.front.slice(0, 30)}`}
                      onClick={() => {
                        if (!window.confirm("이 카드를 삭제할까요?")) return;
                        // 배치 79: 팩 카드는 툼스톤을 남겨 재적용 때 되살아나지 않게 한다.
                        update((s) => ({
                          ...s,
                          cards: s.cards.filter((x) => x.id !== c.id),
                          packTombstones: addPackTombstone(s.packTombstones, c.id),
                        }));
                        setFlipped(false);
                        setIndex(0);
                      }}
                    >
                      삭제
                    </button>
                  </td>
                </tr>
                {editingId === c.id && (
                  <tr>
                    <td colSpan={5}>
                      <label htmlFor={`card-edit-kind-${c.id}`}>종류</label>
                      <select id={`card-edit-kind-${c.id}`} value={editForm.kind}
                        onChange={(e) => setEditForm({ ...editForm, kind: e.target.value })}>
                        {kindOptions.map((k) => (
                          <option key={k} value={k}>{k}</option>
                        ))}
                      </select>
                      <label htmlFor={`card-edit-front-${c.id}`}>앞면 (질문)</label>
                      <textarea id={`card-edit-front-${c.id}`} rows={2} maxLength={5000} value={editForm.front}
                        onChange={(e) => setEditForm({ ...editForm, front: e.target.value })} />
                      <label htmlFor={`card-edit-back-${c.id}`}>뒷면 (답)</label>
                      <textarea id={`card-edit-back-${c.id}`} rows={2} maxLength={10000} value={editForm.back}
                        onChange={(e) => setEditForm({ ...editForm, back: e.target.value })} />
                      <p className="muted">내용만 바꾸고 복습 간격·FSRS 상태는 그대로 유지합니다.</p>
                      <div className="row">
                        <button type="button" className="primary" onClick={() => saveEdit(c.id)}
                          disabled={!editForm.front.trim() || !editForm.back.trim()}>저장</button>
                        <button type="button" className="ghost" onClick={() => setEditingId(null)}>취소</button>
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
                );
              })}
            </tbody>
          </table>
          {visibleCards.length === 0 && <p className="muted">검색 결과가 없습니다.</p>}
          {visibleCards.length > listLimit && (
            <p>
              <button type="button" className="ghost" onClick={() => setListLimit((n) => n + 30)}>
                더 보기 ({listLimit}/{visibleCards.length}장 표시 중)
              </button>
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
