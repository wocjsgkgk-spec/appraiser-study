"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BackupTab from "@/components/BackupTab";
import CalcTab from "@/components/CalcTab";
import CardsTab from "@/components/CardsTab";
import EssayTab from "@/components/EssayTab";
import LawTab from "@/components/LawTab";
import QuizTab from "@/components/QuizTab";
import StatsTab from "@/components/StatsTab";
import { dueCards, todayKey } from "@/lib/cards";
import { buildTodayQueue, daysUntil, ddayLabel } from "@/lib/queue";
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
  const [storageError, setStorageError] = useState("");
  const [recovered, setRecovered] = useState(false);
  const stateRef = useRef<AppState | null>(null);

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
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seed = seedState(todayKey());
        stateRef.current = seed;
        setState(seed);
        return;
      }
      try {
        const parsed = parseImportedState(raw);
        stateRef.current = parsed;
        setState(parsed);
      } catch {
        // 손상된 원본을 지우지 않고 따로 보관한 뒤 샘플로 시작한다.
        try {
          localStorage.setItem(`${STORAGE_KEY}-corrupt-backup`, raw);
        } catch { /* 보관 실패 시에도 화면은 연다 */ }
        setRecovered(true);
        const seed = seedState(todayKey());
        stateRef.current = seed;
        setState(seed);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    const prev = stateRef.current;
    if (!prev) return;
    const next = fn(prev);
    stateRef.current = next;
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStorageError("");
    } catch {
      setStorageError(
        "브라우저 저장에 실패했습니다(공간 부족 등). 백업·사용량 탭에서 지금 JSON을 내보내 보관하세요.",
      );
    }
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
    try {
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
    } catch {
      setAuthError("서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.");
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
          <label htmlFor="app-password">비밀번호</label>
          <input
            id="app-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void login()}
          />
          {authError && <div className="banner" role="alert">{authError}</div>}
          <p>
            <button className="primary" onClick={() => void login()}>
              들어가기
            </button>
          </p>
        </div>
      </main>
    );
  }

  const searchHits = searchQuery.trim() ? searchAll(state, searchQuery) : [];
  const stats = subjectStats(state.attempts);
  const riskSubjects = stats.filter((s) => s.failRisk);

  return (
    <main>
      <h1>감정평가사 학습 프로그램</h1>
      <p className="muted">
        1차 퀴즈와 2차 첨삭 채점을 같은 비중으로 병행하는 개인 전용 학습 도구
      </p>
      {storageError && <div className="banner" role="alert">{storageError}</div>}
      {recovered && (
        <div className="banner" role="alert">
          저장된 데이터를 읽지 못해 샘플 데이터로 시작했습니다. 원본은 브라우저에
          따로 보관했으니, 백업 JSON이 있으면 백업·사용량 탭에서 가져오세요.
        </div>
      )}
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
            aria-pressed={tab === t.id}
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
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>시험일 D-day</strong>
              <span className="muted">응시 연도 공고(Q-Net)로 날짜를 확인해 넣으세요.</span>
            </div>
            <div className="row">
              <label style={{ margin: 0 }}>
                1차 {ddayLabel(daysUntil(state.examDates?.first, today))}{" "}
                <input
                  type="date"
                  style={{ width: "auto" }}
                  value={state.examDates?.first ?? ""}
                  aria-label="1차 시험일"
                  onChange={(e) =>
                    update((s) => ({ ...s, examDates: { ...s.examDates, first: e.target.value || undefined } }))
                  }
                />
              </label>
              <label style={{ margin: 0 }}>
                2차 {ddayLabel(daysUntil(state.examDates?.second, today))}{" "}
                <input
                  type="date"
                  style={{ width: "auto" }}
                  value={state.examDates?.second ?? ""}
                  aria-label="2차 시험일"
                  onChange={(e) =>
                    update((s) => ({ ...s, examDates: { ...s.examDates, second: e.target.value || undefined } }))
                  }
                />
              </label>
            </div>
          </div>
          {queue.map((task) => (
            <div key={task.id} className="card queue-item">
              <input
                type="checkbox"
                aria-label={`${task.title} 완료`}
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
            {searchQuery.trim() && searchHits.length === 0 && (
              <p className="muted">검색 결과가 없습니다.</p>
            )}
            {searchHits.map((hit, i) => (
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
