"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import BackupTab from "@/components/BackupTab";
import CalcTab from "@/components/CalcTab";
import CardsTab from "@/components/CardsTab";
import EssayTab from "@/components/EssayTab";
import LawTab from "@/components/LawTab";
import QuizTab from "@/components/QuizTab";
import StatsTab from "@/components/StatsTab";
import { dueCards, todayKey } from "@/lib/cards";
import { buildTodayQueue } from "@/lib/queue";
import { activeWrongQuestions, subjectStats } from "@/lib/quiz";
import { seedState } from "@/lib/seed";
import { searchAll } from "@/lib/search";
import { parseImportedState } from "@/lib/store";
import type { AppState } from "@/lib/types";

const STORAGE_KEY = "appraiser-study-state-v1";
type Tab = "today" | "quiz" | "essay" | "calc" | "cards" | "law" | "stats" | "backup";

const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "오늘 학습" },
  { id: "quiz", label: "1차 퀴즈" },
  { id: "essay", label: "2차 첨삭 채점" },
  { id: "calc", label: "계산 연습" },
  { id: "cards", label: "암기 카드" },
  { id: "law", label: "법령" },
  { id: "stats", label: "성적·모의고사" },
  { id: "backup", label: "백업·사용량" },
];

export default function Home() {
  const [tab, setTab] = useState<Tab>("today");
  const [state, setState] = useState<AppState | null>(null);
  const [auth, setAuth] = useState<{
    gateEnabled: boolean;
    authed: boolean;
    limits: { dailyCallLimit: number; monthlyTokenLimit: number };
  } | null>(null);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then(setAuth)
      .catch(() =>
        setAuth({
          gateEnabled: false,
          authed: true,
          limits: { dailyCallLimit: 100, monthlyTokenLimit: 1_000_000 },
        }),
      );
    const raf = requestAnimationFrame(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        setState(raw ? parseImportedState(raw) : seedState(todayKey()));
      } catch {
        setState(seedState(todayKey()));
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 저장 공간 부족 등은 무시하고 화면 상태는 유지
      }
      return next;
    });
  }, []);

  const today = todayKey();
  const queue = useMemo(() => {
    if (!state) return [];
    return buildTodayQueue(state, today, {
      wrongCount: activeWrongQuestions(state.questions, state.wrongNotes).length,
      dueCardCount: dueCards(state.cards, today).length,
    });
  }, [state, today]);

  async function login() {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) {
      setAuth((a) => (a ? { ...a, authed: true } : a));
      setAuthError("");
    } else {
      setAuthError("비밀번호가 다릅니다.");
    }
  }

  if (!state || !auth) {
    return (
      <main>
        <h1>감정평가사 학습 프로그램</h1>
        <p className="muted">불러오는 중...</p>
      </main>
    );
  }

  if (auth.gateEnabled && !auth.authed) {
    return (
      <main>
        <h1>감정평가사 학습 프로그램</h1>
        <div className="card" style={{ maxWidth: 380 }}>
          <label>비밀번호</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void login()}
          />
          {authError && <div className="banner">{authError}</div>}
          <p>
            <button className="primary" onClick={() => void login()}>
              들어가기
            </button>
          </p>
        </div>
      </main>
    );
  }

  const stats = subjectStats(state.attempts);
  const riskSubjects = stats.filter((s) => s.failRisk);

  return (
    <main>
      <h1>감정평가사 학습 프로그램</h1>
      <p className="muted">
        1차 퀴즈와 2차 첨삭 채점을 같은 비중으로 병행하는 개인 전용 학습 도구
      </p>
      {!auth.gateEnabled && (
        <div className="banner">
          로컬 개발 모드: 환경변수 APP_PASSWORD가 없어 비밀번호 게이트가 꺼져
          있습니다. 배포할 때는 반드시 설정하세요.
        </div>
      )}
      <nav className="tabs">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "active" : ""}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "today" && (
        <section>
          <h2>오늘 학습 큐 ({today})</h2>
          {riskSubjects.length > 0 && (
            <div className="banner">
              과락 위험 과목: {riskSubjects.map((s) => `${s.subject} ${s.accuracy}%`).join(", ")}
              {" "}— 오늘 큐에서 이 과목을 우선하세요.
            </div>
          )}
          {queue.map((task) => (
            <div key={task.id} className="card queue-item">
              <input
                type="checkbox"
                checked={task.done}
                onChange={(e) =>
                  update((s) => {
                    const done = new Set(s.completions[today] ?? []);
                    if (e.target.checked) done.add(task.id);
                    else done.delete(task.id);
                    return {
                      ...s,
                      completions: { ...s.completions, [today]: [...done] },
                    };
                  })
                }
              />
              <div style={{ flex: 1 }}>
                <strong className={task.done ? "done-title" : ""}>{task.title}</strong>
                <div className="muted">{task.detail}</div>
              </div>
              <button className="ghost" onClick={() => setTab(task.tab)}>
                하러 가기
              </button>
            </div>
          ))}
          <div className="card">
            <h3>통합 검색 (초성 가능, 예: ㄱㅈㅍㄱ)</h3>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="문제, 문항, 조문, 카드 검색"
              aria-label="통합 검색"
              style={{ width: "100%" }}
            />
            {searchQuery.trim() && searchAll(state, searchQuery).length === 0 && (
              <p className="muted">검색 결과가 없습니다.</p>
            )}
            {searchAll(state, searchQuery).map((hit, i) => (
              <div key={i} className="row" style={{ justifyContent: "space-between", marginTop: 8 }}>
                <span><span className="badge">{hit.kind}</span> {hit.title} <span className="muted">{hit.detail}</span></span>
                <button className="ghost" onClick={() => setTab(hit.tab)}>이동</button>
              </div>
            ))}
          </div>
          <p className="muted">
            완료 {queue.filter((t) => t.done).length} / {queue.length}개 ·
            데이터는 이 브라우저에 저장됩니다. 백업·사용량 탭에서 주기적으로
            JSON을 내보내세요.
          </p>
        </section>
      )}
      {tab === "quiz" && <QuizTab state={state} update={update} />}
      {tab === "essay" && <EssayTab state={state} update={update} />}
      {tab === "calc" && <CalcTab state={state} update={update} />}
      {tab === "cards" && <CardsTab state={state} update={update} />}
      {tab === "law" && <LawTab state={state} update={update} />}
      {tab === "stats" && <StatsTab state={state} update={update} />}
      {tab === "backup" && (
        <BackupTab state={state} update={update} limits={auth.limits} />
      )}
    </main>
  );
}
