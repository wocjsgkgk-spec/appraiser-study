"use client";
import { useMemo, useState } from "react";
import {
  filterQuickNotes, recentActivity, sessionBalance, sessionMinutes, smartSession,
} from "@/lib/batch23";
import type { AppState } from "@/lib/types";
import { localDateKey } from "@/lib/exam";
import { uid } from "./shared";

type Update = (fn: (s: AppState) => AppState) => void;

/** 스마트 혼합 복습 세션: 1차·2차 같은 비중으로 번갈아 배치 */
export function SmartSession({ state, today, go }: { state: AppState; today: string; go: (t: string) => void }) {
  const steps = useMemo(() => smartSession(state, today), [state, today]);
  const bal = sessionBalance(steps);
  return (
    <section className="card smart-session" aria-label="스마트 혼합 복습 세션">
      <div className="section-head">
        <h3>스마트 혼합 복습 세션</h3>
        <span className="muted">총 약 {sessionMinutes(steps)}분 · 1차 {bal.first}분 / 2차 {bal.second}분 (같은 비중)</span>
      </div>
      <ol className="session-steps">
        {steps.map((s, i) => (
          <li key={s.id} className="session-step">
            <span className="session-num" aria-hidden="true">{i + 1}</span>
            <div className="session-body">
              <strong><span className="badge accent">{s.side}</span> {s.title}</strong>
              <div className="muted">{s.detail} · 약 {s.minutes}분</div>
            </div>
            <button type="button" className="ghost" onClick={() => go(s.tab)}>시작</button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 빠른 메모: 고정·검색·삭제, 백업·동기화에 포함 */
export function QuickNotes({ state, update }: { state: AppState; update: Update }) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const notes = filterQuickNotes(state.quickNotes ?? [], query);
  const add = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    update((s) => ({
      ...s,
      quickNotes: [{ id: uid(), text: text.slice(0, 2000), createdAt: new Date().toISOString() },
        ...(s.quickNotes ?? [])].slice(0, 200),
    }));
  };
  return (
    <div className="card" aria-label="빠른 메모">
      <h3>빠른 메모</h3>
      <div className="row">
        <input value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)} placeholder="떠오른 쟁점·암기 포인트"
          aria-label="새 메모" style={{ flex: 1 }}
          onKeyDown={(e) => e.key === "Enter" && add()} />
        <button type="button" className="primary" onClick={add} disabled={!draft.trim()}>추가</button>
      </div>
      {(state.quickNotes?.length ?? 0) > 3 && (
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="메모 검색 (초성 가능)"
          aria-label="메모 검색" style={{ width: "100%", marginTop: 8 }} />
      )}
      {notes.length === 0 ? (
        <p className="muted">메모가 없습니다. 공부 중 떠오른 것을 바로 적어 두세요.</p>
      ) : (
        <ul className="quick-notes">
          {notes.map((n) => (
            <li key={n.id}>
              <span>{n.pinned ? <span className="badge accent">고정</span> : null} {n.text}</span>
              <span className="row">
                <button type="button" className="ghost" aria-label={n.pinned ? "고정 해제" : "고정"}
                  onClick={() => update((s) => ({ ...s, quickNotes: (s.quickNotes ?? []).map((x) => x.id === n.id ? { ...x, pinned: !x.pinned } : x) }))}>
                  {n.pinned ? "고정 해제" : "고정"}
                </button>
                <button type="button" className="ghost" aria-label="메모 삭제"
                  onClick={() => update((s) => ({ ...s, quickNotes: (s.quickNotes ?? []).filter((x) => x.id !== n.id) }))}>
                  삭제
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 최근 활동 타임라인 */
export function RecentActivity({ state, go }: { state: AppState; go: (t: string) => void }) {
  const items = recentActivity(state, 8);
  return (
    <div className="card" aria-label="최근 활동">
      <h3>최근 활동</h3>
      {items.length === 0 ? (
        <p className="muted">아직 기록이 없습니다. 1차 풀이나 2차 답안부터 시작해 보세요.</p>
      ) : (
        <ul className="activity-list">
          {items.map((a, i) => (
            <li key={`${a.at}-${i}`}>
              <span className="badge">{a.kind}</span>
              <span>{a.label}</span>
              <span className="muted">{localDateKey(a.at)}</span>
              <button type="button" className="ghost" onClick={() => go(a.tab)}>이동</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
