"use client";

import { speechText } from "@/lib/batch23";
import { useState } from "react";
import { dueCards, reviewCard, todayKey } from "@/lib/cards";
import { leechCards } from "@/lib/ops";
import type { AppState, CardRating } from "@/lib/types";
import { uid, type Updater } from "./shared";

export default function CardsTab({
  state,
  update,
}: {
  state: AppState;
  update: Updater;
}) {
  const today = todayKey();
  const due = dueCards(state.cards, today);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [form, setForm] = useState({ front: "", back: "", kind: "법규 조문" });
  const current = due[Math.min(index, Math.max(0, due.length - 1))];

  function rate(rating: CardRating) {
    if (!current) return;
    update((s) => ({
      ...s,
      cards: s.cards.map((c) => (c.id === current.id ? reviewCard(c, rating, today) : c)),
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
    setForm({ ...form, front: "", back: "" });
  }

  return (
    <section className="tab-section">
      <h2>암기 카드</h2>
      <p className="muted">
        전체 {state.cards.length}장 · 오늘 복습 {due.length}장 · FSRS 간격 반복 적용
      </p>
      {current ? (
        <div className="card">
          <span className="badge">{current.kind}</span>{" "}
          <span className="muted">복습 {current.reviews}회 · 간격 {current.intervalDays}일</span>
          <button
            type="button"
            className="flip-card"
            onClick={() => setFlipped((v) => !v)}
            aria-pressed={flipped}
            aria-label={flipped ? "카드 뒷면, 누르면 앞면" : "카드 앞면, 누르면 뒷면"}
          >
            {flipped ? current.back : current.front}
          </button>
          <p className="muted" style={{ textAlign: "center" }}>
            카드를 누르면 뒤집힙니다 ({flipped ? "뒷면" : "앞면"})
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
              }}>🔊 읽어주기</button>
            <button type="button" className="ghost" aria-label="읽어주기 멈춤"
              onClick={() => { try { window.speechSynthesis.cancel(); } catch { /* 무시 */ } }}>멈춤</button>
          </div>
          {flipped && (
            <div className="row" style={{ justifyContent: "center" }}>
              <button className="ghost rate-unknown" onClick={() => rate("unknown")}>모름</button>
              <button className="ghost rate-vague" onClick={() => rate("vague")}>애매</button>
              <button className="primary rate-known" onClick={() => rate("known")}>앎</button>
            </div>
          )}
        </div>
      ) : (
        <div className="card">오늘 복습할 카드가 없습니다. 아래에서 새 카드를 등록하세요.</div>
      )}

      <div className="card">
        <h3>카드 등록</h3>
        <label>종류</label>
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
          {["법규 조문", "이론 키워드", "계산 공식", "용어 정의", "시험 제도"].map((k) => (
            <option key={k} value={k}>{k}</option>
          ))}
        </select>
        <label>앞면 (질문)</label>
        <textarea rows={2} value={form.front} onChange={(e) => setForm({ ...form, front: e.target.value })} />
        <label>뒷면 (답)</label>
        <textarea rows={2} value={form.back} onChange={(e) => setForm({ ...form, back: e.target.value })} />
        <p><button className="primary" onClick={addCard}>등록</button></p>
      </div>

      {leechCards(state.cards).length > 0 && (
        <div className="card card-accent">
          <h3>자주 잊는 카드 {leechCards(state.cards).length}장</h3>
          <p className="muted">여러 번 잊어버린 카드입니다. 앞면을 더 쉽게 쪼개거나 예시를 붙여 다시 등록하면 기억에 남습니다.</p>
          <ul>{leechCards(state.cards).map((c) => <li key={c.id}>{c.front} <span className="muted">({c.kind} · 잊음 {c.fsrs?.lapses ?? 0}회)</span></li>)}</ul>
        </div>
      )}
      <h3>카드 목록</h3>
      <div className="card">
        <table>
          <thead>
            <tr><th>앞면</th><th>종류</th><th>다음 복습일</th><th>간격</th></tr>
          </thead>
          <tbody>
            {state.cards.map((c) => (
              <tr key={c.id}>
                <td>{c.front}</td>
                <td>{c.kind}</td>
                <td>{c.dueDate}</td>
                <td>{c.intervalDays}일</td>
                <td>
                  <button
                    className="ghost"
                    aria-label={`카드 삭제: ${c.front.slice(0, 30)}`}
                    onClick={() => {
                      if (!window.confirm("이 카드를 삭제할까요?")) return;
                      update((s) => ({ ...s, cards: s.cards.filter((x) => x.id !== c.id) }));
                      setFlipped(false);
                      setIndex(0);
                    }}
                  >
                    삭제
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
