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
import { activeWrongQuestions } from "@/lib/quiz";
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
import { formatMinutes, nextUndoneTask, remainingMinutes } from "@/lib/ux";
import ScheduleCard from "@/components/ScheduleCard";
import DailyMissions from "@/components/DailyMissions";
import FocusTimer from "@/components/FocusTimer";
import { cockpitSummary } from "@/lib/cockpit";
import CommandPalette from "@/components/CommandPalette";
import AppTourButton from "@/components/AppTour";
import { QuickNotes, RecentActivity, SmartSession } from "@/components/TodayExtras";
import WeeklyPlanner from "@/components/WeeklyPlanner";
import { nextThemePref, normalizeThemePref, themeAttr, themeLabel, type ThemePref } from "@/lib/batch23";
import type { AppState } from "@/lib/types";
import Batch26Panel from "@/components/Batch26Panel";
// sonner 2.0.8 (MIT, https://github.com/emilkowalski/sonner) 버전 고정
import { Toaster, toast } from "sonner";
import { densityLabel, nextDensity, normalizeDensity, toastMessage, type Density } from "@/lib/batch26";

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

const TABS: { id: Tab; label: string; short: string; icon: string }[] = [
  { id: "today", label: "오늘 학습", short: "오늘", icon: "M4 5h16M4 5v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1M8 2v4M16 2v4M9 15l2 2 4-4" },
  { id: "quiz", label: "1차 퀴즈", short: "1차", icon: "M9 6h11M9 12h11M9 18h11M4 5l1 1 2-2M4 11l1 1 2-2M4 17l1 1 2-2" },
  { id: "essay", label: "2차 첨삭 채점", short: "2차", icon: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" },
  { id: "calc", label: "계산 연습", short: "계산", icon: "M6 2h12a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM8 6h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 15h.01M12 15h.01M15.5 15h.01M8.5 19h.01M12 19h.01M15.5 19h.01" },
  { id: "cards", label: "암기 카드", short: "카드", icon: "M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 18l9 5 9-5" },
  { id: "law", label: "법령", short: "법령", icon: "M12 3v18M5 21h14M12 6l-5 0M12 6l5 0M7 6l-2.5 6a3.5 3.5 0 0 0 5 0L7 6ZM17 6l-2.5 6a3.5 3.5 0 0 0 5 0L17 6Z" },
  { id: "tutor", label: "AI 튜터", short: "튜터", icon: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2zM8 9h8M8 13h5" },
  { id: "stats", label: "성적·모의고사", short: "성적", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { id: "backup", label: "백업·사용량", short: "백업", icon: "M21 8v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8M3 8l2-5h14l2 5H3ZM10 12h4" },
];

/** 앱 헤더: 브랜드 + 시험 D-day 칩 */
function AppHeader({
  firstDday,
  secondDday,
  theme,
  onTheme,
  density,
  onDensity,
  palette,
}: {
  firstDday?: string;
  secondDday?: string;
  theme?: ThemePref;
  onTheme?: () => void;
  density?: Density;
  onDensity?: () => void;
  palette?: React.ReactNode;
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
        <div className="header-actions">
          {palette}
          {onDensity && density && (
            <button type="button" className="ghost theme-toggle" onClick={onDensity}
              aria-label={`화면 밀도 전환, 현재 ${densityLabel(density)}`}>
              {density === "compact" ? "▦" : "▤"} {densityLabel(density)}
            </button>
          )}
          {onTheme && theme && (
            <button type="button" className="ghost theme-toggle" onClick={onTheme}
              aria-label={`테마 전환, 현재 ${themeLabel(theme)}`}>
              {theme === "dark" ? "🌙" : theme === "light" ? "☀️" : "◐"} {themeLabel(theme)}
            </button>
          )}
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
  const [authBusy, setAuthBusy] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [focusGoal, setFocusGoal] = useState(() => {
    try { return normalizeFocusGoal(localStorage.getItem(focusGoalKey(todayKey()))); } catch { return ""; }
  });
  const [storageError, setStorageError] = useState("");
  const [theme, setTheme] = useState<ThemePref>(() => {
    try { return normalizeThemePref(localStorage.getItem("appraiser-theme")); } catch { return "system"; }
  });
  const [density, setDensity] = useState<Density>(() => {
    try { return normalizeDensity(localStorage.getItem("appraiser-density")); } catch { return "comfortable"; }
  });
  const cycleDensity = useCallback(() => {
    setDensity((prev) => {
      const next = nextDensity(prev);
      try { localStorage.setItem("appraiser-density", next); } catch { /* 무시 */ }
      toast.success(toastMessage("density"));
      return next;
    });
  }, []);
  useEffect(() => { document.documentElement.dataset.density = density; }, [density]);
  const cycleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = nextThemePref(prev);
      try { localStorage.setItem("appraiser-theme", next); } catch { /* 무시 */ }
      toast.success(toastMessage("theme"));
      return next;
    });
  }, []);
  useEffect(() => {
    const attr = themeAttr(theme);
    if (attr) document.documentElement.dataset.theme = attr;
    else delete document.documentElement.dataset.theme;
  }, [theme]);
  const [recovered, setRecovered] = useState(false);
  const stateRef = useRef<AppState | null>(null);
  const [queueRef] = useAutoAnimate<HTMLDivElement>();
  const [searchRef] = useAutoAnimate<HTMLDivElement>();
  const prevQueueDone = useRef<number | null>(null);
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const goTab = useCallback((next: Tab) => {
    setTab((prev) => {
      if (prev !== next && typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
      return next;
    });
  }, []);

  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>("[aria-current='page']")
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "auto" });
  }, [tab]);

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
      toast.success(toastMessage("queue-done"));
    }
    prevQueueDone.current = done;
  }, [queue]);

  useEffect(() => tinykeys(window, shortcutBindings((t) => goTab(t))), [goTab]);

  async function login() {
    if (authBusy || !password) return;
    setAuthBusy(true);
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
    } finally {
      setAuthBusy(false);
    }
  }

  if (!state || !auth) {
    return (
      <>
        <AppHeader />
        <main aria-busy="true">
          <p className="sr-only" role="status">학습 데이터를 불러오는 중입니다.</p>
          <div className="skeleton-hero" aria-hidden="true" />
          <div className="skeleton-grid" aria-hidden="true">
            <div className="skeleton-card" /><div className="skeleton-card" />
            <div className="skeleton-card" /><div className="skeleton-card" />
          </div>
          <div className="skeleton-card skeleton-wide" aria-hidden="true" />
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
            <button className="primary" disabled={authBusy || !password} aria-busy={authBusy} onClick={() => void login()}>
              {authBusy ? "확인 중..." : "들어가기"}
            </button>
          </div>
        </main>
      </>
    );
  }

  const searchHits = searchQuery.trim() ? searchAll(state, searchQuery) : [];
  const cockpit = cockpitSummary(state, today);
  const doneCount = queue.filter((t) => t.done).length;
  const queuePercent = queue.length > 0 ? Math.round((doneCount / queue.length) * 100) : 0;

  return (
    <>
      <AppHeader
        theme={theme}
        onTheme={cycleTheme}
        density={density}
        onDensity={cycleDensity}
        palette={<><AppTourButton /><CommandPalette state={state} go={(t) => goTab(t as Tab)} onTheme={cycleTheme} /></>}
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
      <nav ref={navRef} className="tabs" aria-label="학습 메뉴" title={SHORTCUT_HINT}>
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "active" : ""}
            aria-pressed={tab === t.id}
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => goTab(t.id)}
          >
            <TabIcon d={t.icon} />
            <span className="tab-label-full">{t.label}</span><span className="tab-label-short" aria-hidden="true">{t.short}</span>
          </button>
        ))}
        <p className="nav-hint">{SHORTCUT_HINT}</p>
      </nav>

      {tab === "today" && (
        <section className="tab-section" aria-label="오늘 학습">
          <h2 className="sr-only">오늘 학습 큐 ({today})</h2>
          <div className="study-hero cockpit-hero">
            <div className="study-hero-copy">
              <p className="study-eyebrow">
                학습 콕핏 · {today}
                {cockpit.next
                  ? ` · 다음 일정 ${cockpit.next.label} ${cockpit.next.status === "ongoing" ? "진행 중" : ddayLabel(cockpit.next.daysLeft)} (${cockpit.next.date})`
                  : " · 시험 일정 미설정"}
              </p>
              <h2 className="study-hero-title">{focusHeadline(doneCount, queue.length)}</h2>
              <label className="study-goal-label" htmlFor="focus-goal">오늘 한 줄 목표</label>
              <input id="focus-goal" className="study-goal-input" value={focusGoal} maxLength={80}
                placeholder="예: 민법 오답 20개와 논술 1문항 첨삭"
                onChange={(e) => { const v = normalizeFocusGoal(e.target.value); setFocusGoal(e.target.value); try { localStorage.setItem(focusGoalKey(today), v); } catch { /* 무시 */ } }} />
              {nextUndoneTask(queue) ? (
                <button type="button" className="hero-next" onClick={() => goTab(nextUndoneTask(queue)!.tab)}>
                  다음 할 일 바로 시작: {nextUndoneTask(queue)!.title} →
                </button>
              ) : queue.length > 0 ? (
                <p className="hero-done">오늘 큐를 모두 마쳤습니다. 가볍게 복습만 남겨 두세요.</p>
              ) : null}
              <div className="cockpit-strip" aria-label="학습 콕핏 요약">
                <div className="cockpit-metric">
                  <span className="cockpit-label">다음 일정</span>
                  <strong>{cockpit.next ? (cockpit.next.status === "ongoing" ? "진행 중" : ddayLabel(cockpit.next.daysLeft)) : "미설정"}</strong>
                  <span className="cockpit-detail">{cockpit.next ? `${cockpit.next.label} · ${cockpit.next.date}` : "아래 일정 카드에서 등록"}</span>
                </div>
                <div className="cockpit-metric">
                  <span className="cockpit-label">오늘 진행</span>
                  <strong>{doneCount}/{queue.length}개</strong>
                  <span className="cockpit-detail">남은 예상 {formatMinutes(remainingMinutes(queue))} · 공부 {cockpit.todayStudyMinutes}/{cockpit.dailyGoalMinutes}분</span>
                </div>
                <div className="cockpit-metric">
                  <span className="cockpit-label">연속 학습</span>
                  <strong>{cockpit.streak}일</strong>
                  <span className="cockpit-detail">오답 {cockpit.wrongCount}문항 · 카드 {cockpit.dueCardCount}장 대기</span>
                </div>
                <div className="cockpit-metric cockpit-balance">
                  <span className="cockpit-label">1차·2차 균형 (최근 7일)</span>
                  <div className="balance-gauge" role="img" aria-label={`1차 목표 달성 ${cockpit.balance.firstRate}%, 2차 목표 달성 ${cockpit.balance.secondRate}%. ${cockpit.balance.label}`}>
                    <span className="balance-first" style={{ width: `${cockpit.balance.firstShare}%` }} />
                    <span className="balance-second" style={{ width: `${100 - cockpit.balance.firstShare}%` }} />
                  </div>
                  <span className="cockpit-detail">
                    1차 {cockpit.balance.first}/{cockpit.balance.firstGoal}문항 ({cockpit.balance.firstRate}%) · 2차 {cockpit.balance.second}/{cockpit.balance.secondGoal}답안 ({cockpit.balance.secondRate}%)
                  </span>
                </div>
              </div>
            </div>
            <div className="study-ring" role="img" aria-label={`오늘 진행률 ${queuePercent}%`}
              style={{ background: `conic-gradient(var(--gold) ${queuePercent * 3.6}deg, rgba(255,255,255,.18) 0deg)` }}>
              <span>{queuePercent}%</span>
            </div>
          </div>
          {cockpit.riskSubjects.length > 0 && (
            <div className="banner danger">
              과락 위험 과목: {cockpit.riskSubjects.join(", ")} — 오늘 미션과 큐에서 이 과목을 우선하세요.
            </div>
          )}
          <DailyMissions state={state} today={today} update={update} go={(t) => goTab(t as Tab)} />
          <SmartSession state={state} today={today} go={(t) => goTab(t as Tab)} />
          <div className="section-head">
            <h3>오늘 큐</h3>
            <span className="muted">⠿ 손잡이를 끌거나 키보드로 순서를 조정할 수 있습니다{queue.some((t) => t.carriedOver) ? " · 어제 과제는 이월로 표시됩니다" : ""}</span>
          </div>
          {queue.length === 0 && (
            <div className="card empty-state">
              <strong>오늘 큐가 비어 있습니다.</strong>
              <p className="muted">암기 카드 복습이나 1차 오답 다시 풀기부터 가볍게 시작해 보세요.</p>
              <div className="row" style={{ justifyContent: "center" }}>
                <button className="primary" onClick={() => goTab("cards")}>암기 카드로 가기</button>
                <button className="ghost" onClick={() => goTab("quiz")}>1차 퀴즈로 가기</button>
              </div>
            </div>
          )}
          <DndContext sensors={dndSensors} onDragEnd={onQueueDragEnd}>
            <SortableContext items={queue.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              <div ref={queueRef} className="queue-list">
                {queue.map((task) => (
                  <SortableQueueItem key={task.id} task={task}
                    onGo={() => goTab(task.tab)}
                    onToggle={(checked) => update((s) => {
                      const done = new Set(s.completions[today] ?? []);
                      if (checked) done.add(task.id); else done.delete(task.id);
                      return { ...s, completions: { ...s.completions, [today]: [...done] } };
                    })} />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          <div className="today-panels">
          <Batch26Panel state={state} today={today} />
          <WeeklyPlanner state={state} today={today} update={update} go={(t) => goTab(t)} />
          <ScheduleCard state={state} today={today} update={update} />
          <QuickNotes state={state} update={update} />
          <RecentActivity state={state} go={(t) => goTab(t as Tab)} />
          <div className="card">
            <h3>통합 검색 (초성 가능, 예: ㄱㅈㅍㄱ)</h3>
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="문제, 문항, 조문, 카드 검색"
              aria-label="통합 검색"
              style={{ width: "100%" }}
            />
            {searchQuery.trim() && (
              <div className="row search-meta">
                <span className="muted" role="status">
                  {searchHits.length > 0 ? `${searchHits.length}건 찾았습니다.` : "검색 결과가 없습니다. 초성이나 다른 단어로 시도해 보세요."}
                </span>
                <button type="button" className="ghost" onClick={() => setSearchQuery("")}>검색 지우기</button>
              </div>
            )}
            <div ref={searchRef}>
            {searchHits.map((hit, i) => (
              <div key={i} className="search-hit">
                <span><span className="badge accent">{hit.kind}</span> {hit.title} <span className="muted">{hit.detail}</span></span>
                <button
                  className="ghost"
                  aria-label={`${hit.title}으로 이동`}
                  onClick={() => goTab(hit.tab)}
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
      {tab === "stats" && <StatsTab state={state} update={update} go={(t) => setTab(t as Tab)} />}
      {tab === "backup" && (
        <BackupTab state={state} update={update} limits={auth.limits} />
      )}
      </main>
      <FocusTimer update={update} />
      <Toaster position="bottom-center" richColors closeButton />
      <footer className="app-footer">
        감정평가사 학습 프로그램 · 데이터는 이 브라우저 IndexedDB에 저장됩니다
      </footer>
    </>
  );
}
