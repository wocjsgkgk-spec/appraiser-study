"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import BackupTab from "@/components/BackupTab";
import CalcTab from "@/components/CalcTab";
import CardsTab from "@/components/CardsTab";
import EssayTab from "@/components/EssayTab";
import LawTab from "@/components/LawTab";
import QuizTab from "@/components/QuizTab";
import StatsTab from "@/components/StatsTab";
import TutorTab from "@/components/TutorTab";
import { dueCards, todayKey } from "@/lib/cards";
import { buildTodayQueue, daysUntil, ddayLabel } from "@/lib/queue";
import { activeWrongQuestions, subjectStats } from "@/lib/quiz";
import { seedState } from "@/lib/seed";
import { searchAll } from "@/lib/search";
import { parseImportedState } from "@/lib/store";
import { loadStateFromIdb, pickInitialRaw, saveStateToIdb } from "@/lib/idbStore";
import { celebrate } from "@/lib/celebrate";
import { focusGoalKey, focusHeadline, normalizeFocusGoal } from "@/lib/focusGoal";
import MobileSheet from "@/components/MobileSheet";
import { useAutoAnimate } from "@formkit/auto-animate/react";
// @dnd-kit/core 6.3.1, @dnd-kit/sortable 10.0.0 (MIT, https://github.com/clauderic/dnd-kit) 버전 고정
import { DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reorderIds } from "@/lib/analysis";
// tinykeys 4.0.1 (MIT, https://github.com/jamiebuilds/tinykeys) 버전 고정 — Alt+숫자 탭 이동
import { tinykeys } from "tinykeys";
import { SHORTCUT_HINT, shortcutBindings } from "@/lib/shortcuts";
import type { QueueTask } from "@/lib/queue";
import type { AppState } from "@/lib/types";

const STORAGE_KEY = "appraiser-study-state-v1";
type Tab = "today" | "quiz" | "essay" | "calc" | "cards" | "law" | "tutor" | "stats" | "backup";

/** 탭 아이콘 (인라인 SVG, stroke=currentColor) */
function TabIcon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  );
}

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "today", label: "오늘 학습", icon: "M4 5h16M4 5v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1M8 2v4M16 2v4M9 15l2 2 4-4" },
  { id: "quiz", label: "1차 퀴즈", icon: "M9 6h11M9 12h11M9 18h11M4 5l1 1 2-2M4 11l1 1 2-2M4 17l1 1 2-2" },
  { id: "essay", label: "2차 첨삭 채점", icon: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" },
  { id: "calc", label: "계산 연습", icon: "M6 2h12a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM8 6h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 15h.01M12 15h.01M15.5 15h.01M8.5 19h.01M12 19h.01M15.5 19h.01" },
  { id: "cards", label: "암기 카드", icon: "M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5" },
  { id: "law", label: "법령", icon: "M12 3v18M5 21h14M12 6l-5 0M12 6l5 0M7 6l-2.5 6a3.5 3.5 0 0 0 5 0L7 6ZM17 6l-2.5 6a3.5 3.5 0 0 0 5 0L17 6Z" },
  { id: "tutor", label: "AI 튜터", icon: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5" },
  { id: "stats", label: "성적·모의고사", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { id: "backup", label: "백업·사용량", icon: "M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8M3 8l2-5h14l2 5H3ZM10 12h4" },
];

/** 앱 헤더: 브랜드 + 시험 D-day 칩 */
function AppHeader({
  firstDday,
  secondDday,
}: {
  firstDday?: string;
  secondDday?: string;
}) {
  return (
    <header className="app-header">
      <div className="app-header-inner">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              focusable="false"
            >
              <path d="M12 3v18M5 21h14M12 6l-5 0M12 6l5 0M7 6l-2.5 6a3.5 3.5 0 0 0 5 0L7 6ZM17 6l-2.5 6a3.5 3.5 0 0 0 5 0L17 6Z" />
            </svg>
          </span>
          <div className="brand-text">
            <h1 className="brand-title">감정평가사 학습 프로그램</h1>
            <p className="brand-subtitle">
              1차 퀴즈와 2차 첨삭 채점을 같은 비중으로 병행하는 개인 전용 학습 도구
            </p>
          </div>
        </div>
        {(firstDday !== undefined || secondDday !== undefined) && (
          <div className="header-ddays" aria-label="시험일까지 남은 기간">
            <span className={`dday-chip${firstDday ? "" : " unset"}`}>
              <span className="dday-label">1차</span>
              <strong>{firstDday || "미설정"}</strong>
            </span>
            <span className={`dday-chip${secondDday ? "" : " unset"}`}>
              <span className="dday-label">2차</span>
              <strong>{secondDday || "미설정"}</strong>
            </span>
          </div>
        )}
      </div>
    </header>
  );
}


function SortableQueueItem({ task, onToggle, onGo }: { task: QueueTask; onToggle: (checked: boolean) => void; onGo: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <div ref={setNodeRef} className="card queue-item" style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}>
      <button type="button" className="ghost drag-handle" aria-label={`${task.title} 순서 끌어서 조정`} {...attributes} {...listeners}>⠿</button>
      <input type="checkbox" aria-label={`${task.title} 완료`} checked={task.done} onChange={(e) => onToggle(e.target.checked)} />
      <div className="queue-body">
        <strong className={task.done ? "done-title" : ""}>{task.title}</strong>
        {task.carriedOver && <span className="badge law">어제에서 이월</span>}{" "}
        <span className="badge">약 {task.minutes}분</span>
        <div className="muted">{task.detail}</div>
      </div>
      <button className="ghost" aria-label={`${task.title} 하러 가기`} onClick={onGo}>하러 가기</button>
    </div>
  );
}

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
  const [focusGoal, setFocusGoal] = useState(() => {
    try { return normalizeFocusGoal(localStorage.getItem(focusGoalKey(todayKey()))); } catch { return ""; }
  });
  const [storageError, setStorageError] = useState("");
  const [recovered, setRecovered] = useState(false);
  const stateRef = useRef<AppState | null>(null);
  const [queueRef] = useAutoAnimate<HTMLDivElement>();
  const [searchRef] = useAutoAnimate<HTMLDivElement>();
  const prevQueueDone = useRef<number | null>(null);
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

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
    let cancelled = false;
    (async () => {
      // IndexedDB(idb) 우선, 비어 있으면 기존 localStorage 데이터를 그대로 이전한다.
      const idbRaw = await loadStateFromIdb();
      const localRaw = localStorage.getItem(STORAGE_KEY);
      const { raw, migrate } = pickInitialRaw(idbRaw, localRaw);
      if (cancelled) return;
      if (!raw) {
        const seed = seedState(todayKey());
        stateRef.current = seed;
        setState(seed);
        void saveStateToIdb(JSON.stringify(seed));
        return;
      }
      try {
        const parsed = parseImportedState(raw);
        stateRef.current = parsed;
        setState(parsed);
        if (migrate) void saveStateToIdb(JSON.stringify(parsed));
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
    })();
    return () => { cancelled = true; };
  }, []);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    const prev = stateRef.current;
    if (!prev) return;
    const next = fn(prev);
    stateRef.current = next;
    setState(next);
    const json = JSON.stringify(next);
    void saveStateToIdb(json).then((ok) => {
      if (ok) { setStorageError(""); return; }
      // IndexedDB 실패 시 localStorage로 폴백한다.
      try {
        localStorage.setItem(STORAGE_KEY, json);
        setStorageError("");
      } catch {
        setStorageError(
          "브라우저 저장에 실패했습니다(공간 부족 등). 백업·사용량 탭에서 지금 JSON을 내보내 보관하세요.",
        );
      }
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

  function onQueueDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = queue.map((t) => t.id);
    const next = reorderIds(ids, String(e.active.id), String(e.over.id));
    update((s) => ({ ...s, queueOrder: next }));
  }

  useEffect(() => {
    if (queue.length === 0) return;
    const done = queue.filter((t) => t.done).length;
    if (prevQueueDone.current !== null && done === queue.length && prevQueueDone.current < queue.length) {
      void celebrate();
    }
    prevQueueDone.current = done;
  }, [queue]);

  useEffect(() => tinykeys(window, shortcutBindings((t) => setTab(t))), []);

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
      <>
        <AppHeader />
        <main>
          <p className="loading-note" role="status">불러오는 중...</p>
        </main>
      </>
    );
  }

  if (auth.gateEnabled && !auth.authed) {
    return (
      <>
        <AppHeader />
        <main>
          <div className="card auth-card">
            <h2 style={{ marginTop: 0 }}>비밀번호 입력</h2>
            <p className="muted">개인 전용 학습 도구입니다. 비밀번호를 입력하세요.</p>
            <label htmlFor="app-password">비밀번호</label>
            <input
              id="app-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void login()}
            />
            {authError && <div className="banner danger" role="alert">{authError}</div>}
            <button className="primary" onClick={() => void login()}>
              들어가기
            </button>
          </div>
        </main>
      </>
    );
  }

  const searchHits = searchQuery.trim() ? searchAll(state, searchQuery) : [];
  const stats = subjectStats(state.attempts);
  const riskSubjects = stats.filter((s) => s.failRisk);
  const doneCount = queue.filter((t) => t.done).length;
  const queuePercent = queue.length > 0 ? Math.round((doneCount / queue.length) * 100) : 0;

  return (
    <>
      <AppHeader
        firstDday={
          state.examDates?.first
            ? ddayLabel(daysUntil(state.examDates.first, today))
            : undefined
        }
        secondDday={
          state.examDates?.second
            ? ddayLabel(daysUntil(state.examDates.second, today))
            : undefined
        }
      />
      <main>
      {storageError && <div className="banner danger" role="alert">{storageError}</div>}
      {recovered && (
        <div className="banner danger" role="alert">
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
      <nav className="tabs" aria-label="학습 메뉴" title={SHORTCUT_HINT}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "active" : ""}
            aria-pressed={tab === t.id}
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => setTab(t.id)}
          >
            <TabIcon d={t.icon} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {tab === "today" && (
        <section className="tab-section" aria-label="오늘 학습">
          <h2 className="sr-only">오늘 학습 큐 ({today})</h2>
          <div className="study-hero">
            <div className="study-hero-copy">
              <p className="study-eyebrow">오늘의 공부 · {today}</p>
              <h2 className="study-hero-title">{focusHeadline(doneCount, queue.length)}</h2>
              <label className="study-goal-label" htmlFor="focus-goal">오늘 한 줄 목표</label>
              <input id="focus-goal" className="study-goal-input" value={focusGoal} maxLength={80}
                placeholder="예: 민법 오답 20개와 논술 1문항 첨삭"
                onChange={(e) => { const v = normalizeFocusGoal(e.target.value); setFocusGoal(e.target.value); try { localStorage.setItem(focusGoalKey(today), v); } catch { /* 무시 */ } }} />
            </div>
            <div className="study-ring" role="img" aria-label={`오늘 진행률 ${queuePercent}%`}
              style={{ background: `conic-gradient(var(--gold) ${queuePercent * 3.6}deg, rgba(255,255,255,.18) 0deg)` }}>
              <span>{queuePercent}%</span>
            </div>
          </div>
          <div className="stat-grid">
            <div className="stat">
              <div className="stat-label">오늘 진행률</div>
              <div className="stat-value">{queuePercent}%</div>
              <div
                className="progress"
                role="progressbar"
                aria-label="오늘 학습 큐 진행률"
                aria-valuenow={queuePercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="progress-fill" style={{ width: `${queuePercent}%` }} />
              </div>
              <div className="stat-detail">완료 {doneCount} / {queue.length}개</div>
            </div>
            <div className="stat">
              <div className="stat-label">복습할 암기 카드</div>
              <div className="stat-value">{dueCards(state.cards, today).length}장</div>
              <div className="stat-detail">전체 {state.cards.length}장 중 오늘 기한</div>
            </div>
            <div className="stat">
              <div className="stat-label">졸업 전 오답</div>
              <div className="stat-value">
                {activeWrongQuestions(state.questions, state.wrongNotes).length}문항
              </div>
              <div className="stat-detail">1차 퀴즈 오답만 다시 풀기에서 반복</div>
            </div>
            <div className="stat">
              <div className="stat-label">과락 위험 과목</div>
              <div className="stat-value">{riskSubjects.length}과목</div>
              <div className="stat-detail">
                {riskSubjects.length > 0
                  ? riskSubjects.map((s) => s.subject).join(", ")
                  : "현재 위험 구간 과목 없음"}
              </div>
            </div>
          </div>
          {riskSubjects.length > 0 && (
            <div className="banner danger">
              과락 위험 과목: {riskSubjects.map((s) => `${s.subject} ${s.accuracy}%`).join(", ")}
              {" "}— 오늘 큐에서 이 과목을 우선하세요.
            </div>
          )}
          <div className="card card-accent">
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
          <p className="muted">
            ⠿ 손잡이를 끌거나 키보드로 오늘 큐 순서를 조정할 수 있습니다. 순서는 저장됩니다.
            오늘 큐 예상 시간 합계 약 {queue.filter((t) => !t.done).reduce((s, t) => s + t.minutes, 0)}분
            {state.studyGoals?.dailyMinutes ? ` (하루 목표 ${state.studyGoals.dailyMinutes}분)` : ""}.
            {queue.some((t) => t.carriedOver) && " 어제 못 끝낸 과제는 이월로 표시됩니다."}
          </p>
          <DndContext sensors={dndSensors} onDragEnd={onQueueDragEnd}>
            <SortableContext items={queue.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              <div ref={queueRef}>
                {queue.map((task) => (
                  <SortableQueueItem key={task.id} task={task}
                    onGo={() => setTab(task.tab)}
                    onToggle={(checked) => update((s) => {
                      const done = new Set(s.completions[today] ?? []);
                      if (checked) done.add(task.id); else done.delete(task.id);
                      return { ...s, completions: { ...s.completions, [today]: [...done] } };
                    })} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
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
            <div ref={searchRef}>
            {searchHits.map((hit, i) => (
              <div key={i} className="search-hit">
                <span><span className="badge accent">{hit.kind}</span> {hit.title} <span className="muted">{hit.detail}</span></span>
                <button
                  className="ghost"
                  aria-label={`${hit.title}으로 이동`}
                  onClick={() => setTab(hit.tab)}
                >
                  이동
                </button>
              </div>
            ))}
            </div>
            {searchHits.length > 0 && (
              <MobileSheet triggerLabel="검색 결과 시트로 보기" title="통합 검색 결과">
                {searchHits.map((hit, i) => (
                  <div key={i} className="search-hit">
                    <span><span className="badge accent">{hit.kind}</span> {hit.title} <span className="muted">{hit.detail}</span></span>
                  </div>
                ))}
              </MobileSheet>
            )}
          </div>
          <p className="muted">
            완료 {doneCount} / {queue.length}개 ·
            데이터는 이 브라우저 IndexedDB에 저장됩니다. 백업·사용량 탭에서 주기적으로
            JSON을 내보내세요.
          </p>
        </section>
      )}
      {tab === "quiz" && <QuizTab state={state} update={update} />}
      {tab === "essay" && <EssayTab state={state} update={update} />}
      {tab === "calc" && <CalcTab state={state} update={update} />}
      {tab === "cards" && <CardsTab state={state} update={update} />}
      {tab === "law" && <LawTab state={state} update={update} />}
      {tab === "tutor" && <TutorTab state={state} update={update} />}
      {tab === "stats" && <StatsTab state={state} update={update} />}
      {tab === "backup" && (
        <BackupTab state={state} update={update} limits={auth.limits} />
      )}
      </main>
      <footer className="app-footer">
        감정평가사 학습 프로그램 · 데이터는 이 브라우저 IndexedDB에 저장됩니다
      </footer>
    </>
  );
}
