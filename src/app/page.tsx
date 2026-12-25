"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";

// 배치 27: 탭은 열 때만 불러온다(pdfjs·KaTeX·차트 등이 첫 로드에 섞이지 않게).
const TabLoading = () => (
  <div className="card" role="status" aria-busy="true">불러오는 중입니다…</div>
);
const BackupTab = dynamic(() => import("@/components/BackupTab"), { loading: TabLoading });
const CalcTab = dynamic(() => import("@/components/CalcTab"), { loading: TabLoading });
const CardsTab = dynamic(() => import("@/components/CardsTab"), { loading: TabLoading });
const EssayTab = dynamic(() => import("@/components/EssayTab"), { loading: TabLoading });
const LawTab = dynamic(() => import("@/components/LawTab"), { loading: TabLoading });
const QuizTab = dynamic(() => import("@/components/QuizTab"), { loading: TabLoading });
const StatsTab = dynamic(() => import("@/components/StatsTab"), { loading: TabLoading });
const TutorTab = dynamic(() => import("@/components/TutorTab"), { loading: TabLoading });
import { dueCards, todayKey } from "@/lib/cards";
import { buildTodayQueue, daysUntil, ddayLabel } from "@/lib/queue";
import { activeWrongQuestions } from "@/lib/quiz";
import { seedState } from "@/lib/seed";
import { searchAll } from "@/lib/search";
import { parseImportedState } from "@/lib/store";
import { createSaveSerializer, initialRawCandidates, loadStateFromIdb, saveStateToIdb } from "@/lib/idbStore";
import { celebrate } from "@/lib/celebrate";
import { focusGoalKey, focusHeadline, normalizeFocusGoal } from "@/lib/focusGoal";
const MobileSheet = dynamic(() => import("@/components/MobileSheet"));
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
import AnimatedNumber from "@/components/AnimatedNumber";
import ScheduleCard from "@/components/ScheduleCard";
import DailyMissions from "@/components/DailyMissions";
import FocusTimer from "@/components/FocusTimer";
import { cockpitSummary } from "@/lib/cockpit";
const CommandPalette = dynamic(() => import("@/components/CommandPalette"));
const AppTourButton = dynamic(() => import("@/components/AppTour"));
import { QuickNotes, RecentActivity, SmartSession } from "@/components/TodayExtras";
import WeeklyPlanner from "@/components/WeeklyPlanner";
import { nextThemePref, normalizeThemePref, themeAttr, themeLabel, type ThemePref } from "@/lib/batch23";
import type { AppState } from "@/lib/types";
import Batch26Panel from "@/components/Batch26Panel";
// sonner 2.0.8 (MIT, https://github.com/emilkowalski/sonner) 버전 고정
import { Toaster, toast } from "sonner";
import { densityLabel, nextDensity, normalizeDensity, toastMessage, type Density } from "@/lib/batch26";
import { hashForTab, msUntilNextMidnight, tabDocumentTitle, tabFromHash, type TabId } from "@/lib/batch29";
import { SAVE_PING_KEY, dockScrollLeft, foreignSaveAction, isForeignSavePing, serializeSavePing } from "@/lib/batch31";
import { HEADER_ICONS, studyStages } from "@/lib/batch40";
import { wrapStoredState, type SearchTarget } from "@/lib/batch48";

const STORAGE_KEY = "appraiser-study-state-v1";
// 다중 탭 안전(배치 31): 탭마다 고유 id와 마지막으로 본 저장 신호를 모듈에 둔다.
const TAB_ID = `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const SAVE_BASELINE = Date.now();
let lastSeenPingRaw: string | null = null;
type Tab = TabId;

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
            <h1 className="brand-title"><span className="brand-title-full">감정평가사 학습 프로그램</span><span className="brand-title-short" aria-hidden="true">감평 학습</span></h1>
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
              <TabIcon d={density === "compact" ? HEADER_ICONS.densityCompact : HEADER_ICONS.densityComfortable} /><span className="header-btn-label"> {densityLabel(density)}</span>
            </button>
          )}
          {onTheme && theme && (
            <button type="button" className="ghost theme-toggle" onClick={onTheme}
              aria-label={`테마 전환, 현재 ${themeLabel(theme)}`}>
              <TabIcon d={theme === "dark" ? HEADER_ICONS.themeDark : theme === "light" ? HEADER_ICONS.themeLight : HEADER_ICONS.themeSystem} /><span className="header-btn-label"> {themeLabel(theme)}</span>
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
      <button type="button" className="ghost drag-handle" aria-label={`${task.title} 순서 끌어서 조정`} {...attributes} {...listeners}><TabIcon d={HEADER_ICONS.drag} /></button>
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
  const [authOffline, setAuthOffline] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebouncedQuery(searchQuery), 150);
    return () => clearTimeout(id);
  }, [searchQuery]);
  const [focusGoalState, setFocusGoalState] = useState(() => {
    const date = todayKey();
    try { return { date, value: normalizeFocusGoal(localStorage.getItem(focusGoalKey(date))) }; }
    catch { return { date, value: "" }; }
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
  const [foreignSave, setForeignSave] = useState(false);
  // 배치 48: 저장 세대와 다른 탭 저장 배너 상태를 ref로도 들고 있어
  // update가 최신본을 덮지 않게 한다.
  const generationRef = useRef(0);
  const foreignSaveRef = useRef(false);
  const foreignChainRef = useRef<Promise<void>>(Promise.resolve());
  const [searchTarget, setSearchTarget] = useState<SearchTarget | null>(null);
  // 다중 탭 안전(배치 31): 탭마다 고유 id를 갖고 저장 성공 시 신호를 남긴다.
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
        // 해시에 탭을 남겨 새로고침·뒤로가기·링크 공유가 같은 화면을 연다(배치 29).
        if (window.location.hash !== hashForTab(next)) {
          window.history.pushState(null, "", hashForTab(next));
        }
      }
      return next;
    });
  }, []);

  const goSearchHit = useCallback((hit: { tab: string; id: string; kind: string }) => {
    setSearchTarget({ tab: hit.tab, id: hit.id, kind: hit.kind, nonce: Date.now() });
    goTab(hit.tab as Tab);
  }, [goTab]);

  // 처음 열 때 해시 탭 복원 + 뒤로/앞으로 가기 동기화 + 탭별 문서 제목
  useEffect(() => {
    const syncFromHash = () => setTab(tabFromHash(window.location.hash));
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    window.addEventListener("popstate", syncFromHash);
    return () => {
      window.removeEventListener("hashchange", syncFromHash);
      window.removeEventListener("popstate", syncFromHash);
    };
  }, []);
  // 로딩이 끝나 nav가 실제로 렌더된 뒤에도 다시 맞춘다(배치 30).
  // 해시로 성적 탭에 바로 들어오면 로딩 중 효과 1회가 소실돼
  // 모바일 독 활성 탭이 화면 밖에 남고 제목도 기본값으로 남았다.
  const loaded = Boolean(state && auth);
  useEffect(() => { document.title = tabDocumentTitle(tab); }, [tab, loaded]);

  useEffect(() => {
    if (!loaded) return;
    // 모바일 독은 컨테이너 스크롤만 직접 맞춘다(배치 31).
    // scrollIntoView는 페이지 스크롤까지 건드리고 해시 직접 진입 시
    // 활성 탭이 화면 밖에 남는 경우가 있었다.
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>("[aria-current='page']");
    if (!nav || !active) return;
    const apply = () => {
      nav.scrollLeft = dockScrollLeft(nav.clientWidth, nav.scrollWidth, active.offsetLeft, active.offsetWidth);
    };
    apply();
    const raf = requestAnimationFrame(apply);
    const timer = setTimeout(apply, 350);
    return () => { cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [tab, loaded]);

  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then(setAuth)
      .catch(() => {
        // 조회 실패를 로컬 개발 모드로 오인하지 않는다. 서버 API는 각자 인증을 검사한다.
        setAuthOffline(true);
        setAuth({
          gateEnabled: false,
          authed: true,
          limits: { dailyCallLimit: 100, monthlyTokenLimit: 1_000_000 },
        });
      });
    let cancelled = false;
    (async () => {
      // IndexedDB 우선, 손상됐으면 localStorage 정상본으로 폴백한다(배치 27).
      const idbRaw = await loadStateFromIdb();
      const localRaw = localStorage.getItem(STORAGE_KEY);
      const candidates = initialRawCandidates(idbRaw, localRaw);
      if (cancelled) return;
      if (candidates.length === 0) {
        const seed = seedState(todayKey());
        stateRef.current = seed;
        setState(seed);
        generationRef.current = 1;
        void saveStateToIdb(wrapStoredState(JSON.stringify(seed), 1, Date.now()));
        return;
      }
      let lastCorrupt: string | null = null;
      for (const candidate of candidates) {
        try {
          const parsed = parseImportedState(candidate.raw);
          stateRef.current = parsed;
          setState(parsed);
          generationRef.current = candidate.generation;
          if (candidate.source === "local") {
            // 폴백본이 최신이면 같은 세대로 IndexedDB에도 옮겨 둔다.
            void saveStateToIdb(wrapStoredState(JSON.stringify(parsed), candidate.generation, candidate.savedAt || Date.now()));
          }
          if (lastCorrupt !== null) setRecovered(true);
          return;
        } catch {
          lastCorrupt = candidate.raw;
        }
      }
      // 전부 손상: 원본을 지우지 않고 보관한 뒤 샘플로 시작한다.
      // 이전 보관본이 있으면 덮어쓰지 않고 최신 보관본을 따로 둔다.
      try {
        const key = `${STORAGE_KEY}-corrupt-backup`;
        const existing = localStorage.getItem(key);
        if (!existing) localStorage.setItem(key, lastCorrupt ?? "");
        else if (existing !== lastCorrupt) {
          localStorage.setItem(`${key}-latest`, lastCorrupt ?? "");
        }
      } catch { /* 보관 실패 시에도 화면은 연다 */ }
      setRecovered(true);
      const seed = seedState(todayKey());
      stateRef.current = seed;
      setState(seed);
    })();
    return () => { cancelled = true; };
  }, []);

  // 저장 직렬화(배치 27): 연속 변경에서 옛 상태가 새 상태를 덮지 않게 한다.
  const writeSavePing = useCallback(() => {
    try {
      const raw = serializeSavePing({ tabId: TAB_ID, at: Date.now() });
      lastSeenPingRaw = raw;
      localStorage.setItem(SAVE_PING_KEY, raw);
    } catch { /* 신호 실패 시에도 저장은 유지 */ }
  }, []);
  const saveSerialized = useRef(
    createSaveSerializer(
      (json) => saveStateToIdb(json),
      (json) => {
        // IndexedDB 실패 시 localStorage로 폴백한다.
        try {
          localStorage.setItem(STORAGE_KEY, json);
          writeSavePing();
          setStorageError("");
        } catch {
          setStorageError(
            "브라우저 저장에 실패했습니다(공간 부족 등). 백업·사용량 탭에서 지금 JSON을 내보내 보관하세요.",
          );
        }
      },
      () => { writeSavePing(); setStorageError(""); },
    ),
  ).current;
  const applyUpdate = useCallback((fn: (s: AppState) => AppState) => {
    const prev = stateRef.current;
    if (!prev) return;
    const next = fn(prev);
    stateRef.current = next;
    setState(next);
    generationRef.current += 1;
    saveSerialized(wrapStoredState(JSON.stringify(next), generationRef.current, Date.now()));
  }, [saveSerialized]);

  // 다른 탭이 저장하면 최신본을 다시 불러온다(배치 31).
  // 입력 중이면 쓰던 내용을 지키기 위해 배너로만 알리고, 버튼으로 불러온다.
  // 배치 48: 세대·시각이 최신인 본(IndexedDB/localStorage 중)을 고른다.
  const reloadLatest = useCallback(async () => {
    const candidates = initialRawCandidates(
      await loadStateFromIdb(),
      localStorage.getItem(STORAGE_KEY),
    );
    for (const candidate of candidates) {
      try {
        const parsed = parseImportedState(candidate.raw);
        if (JSON.stringify(parsed) !== JSON.stringify(stateRef.current)) {
          stateRef.current = parsed;
          setState(parsed);
          toast.success("다른 탭의 최신 학습 기록을 불러왔습니다.");
        }
        generationRef.current = Math.max(generationRef.current, candidate.generation);
        foreignSaveRef.current = false;
        setForeignSave(false);
        return;
      } catch { /* 깨진 후보면 다음 후보를 본다 */ }
    }
  }, []);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    if (!foreignSaveRef.current) {
      applyUpdate(fn);
      return;
    }
    // 배치 48: 배너가 떠 있는 동안의 저장은 최신본을 먼저 불러온 뒤
    // 그 위에 적용한다. 오래된 화면 상태로 최신 기록을 덮지 않는다.
    foreignChainRef.current = foreignChainRef.current.then(async () => {
      if (foreignSaveRef.current) await reloadLatest();
      applyUpdate(fn);
    });
  }, [applyUpdate, reloadLatest]);
  useEffect(() => {
    const check = (raw: string | null) => {
      if (!isForeignSavePing(raw, TAB_ID, lastSeenPingRaw, SAVE_BASELINE)) return;
      lastSeenPingRaw = raw;
      const el = document.activeElement;
      const typing = !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);
      if (foreignSaveAction(typing) === "banner") { foreignSaveRef.current = true; setForeignSave(true); }
      else void reloadLatest();
    };
    const onStorage = (e: StorageEvent) => { if (e.key === SAVE_PING_KEY) check(e.newValue); };
    const onVisible = () => {
      if (document.hidden) return;
      try { check(localStorage.getItem(SAVE_PING_KEY)); } catch { /* 무시 */ }
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reloadLatest]);

  const [today, setToday] = useState(() => todayKey());
  // 앱을 켜 둔 채 자정을 넘기면 날짜 기준 화면을 새 날짜로 다시 잡는다(배치 29).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => { setToday(todayKey()); schedule(); }, msUntilNextMidnight(new Date()) + 500);
    };
    schedule();
    const onVisible = () => { if (!document.hidden) setToday(todayKey()); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  const prevTodayRef = useRef(today);
  useEffect(() => {
    if (prevTodayRef.current !== today) {
      prevTodayRef.current = today;
      prevQueueDone.current = null;
    }
  }, [today]);
  // 날짜가 바뀌면 그날 저장된 한 줄 목표를 보여준다(어제 목표가 남지 않게).
  const focusGoal = focusGoalState.date === today
    ? focusGoalState.value
    : (() => { try { return normalizeFocusGoal(localStorage.getItem(focusGoalKey(today))); } catch { return ""; } })();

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
        <main id="main" aria-busy="true">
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
        <main id="main">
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

  const searchHits = debouncedQuery.trim() ? searchAll(state, debouncedQuery) : [];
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
        palette={<><AppTourButton /><CommandPalette state={state} go={(t) => goTab(t as Tab)} onTheme={cycleTheme} goHit={goSearchHit} /></>}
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
      <a className="skip-link" href="#main">본문으로 건너뛰기</a>
      <main id="main" data-tab={tab}>
      {storageError && <div className="banner danger" role="alert">{storageError}</div>}
      {recovered && (
        <div className="banner danger" role="alert">
          저장된 데이터를 읽지 못해 샘플 데이터로 시작했습니다. 원본은 브라우저에
          따로 보관했으니, 백업 JSON이 있으면 백업·사용량 탭에서 가져오세요.
        </div>
      )}
      {foreignSave && (
        <div className="banner" role="alert">
          다른 탭에서 학습 기록이 저장됐습니다. 입력 중이라 바로 바꾸지
          않았습니다. 다음 저장은 최신 기록을 불러온 뒤 그 위에 반영되니
          덮어쓰지 않습니다.{" "}
          <button type="button" className="primary" onClick={() => void reloadLatest()}>
            최신 기록 불러오기
          </button>
        </div>
      )}
      {authOffline ? (
        <div className="banner" role="status">
          서버 인증 상태를 확인하지 못했습니다. 학습 데이터는 이 브라우저에 그대로
          있고, AI 채점·동기화는 연결이 돌아오면 다시 시도하세요.
        </div>
      ) : !auth.gateEnabled && (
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
            aria-label={t.label}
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
                onChange={(e) => { const v = normalizeFocusGoal(e.target.value); setFocusGoalState({ date: today, value: e.target.value }); try { localStorage.setItem(focusGoalKey(today), v); } catch { /* 무시 */ } }} />
              {nextUndoneTask(queue) ? (
                <button type="button" className="hero-next" onClick={() => goTab(nextUndoneTask(queue)!.tab)}>
                  다음 할 일 바로 시작: {nextUndoneTask(queue)!.title} →
                </button>
              ) : queue.length > 0 ? (
                <p className="hero-done">오늘 큐를 모두 마쳤습니다. 가볍게 복습만 남겨 두세요.</p>
              ) : null}
              <ol className="study-stages" aria-label="오늘 학습 단계">
                {studyStages(doneCount, queue.length, nextUndoneTask(queue)?.title).map((stage, i) => (
                  <li key={stage.id} className={`study-stage ${stage.state}`} aria-current={stage.state === "active" ? "step" : undefined}>
                    <span className="study-stage-num" aria-hidden="true">{stage.state === "done" ? "✓" : i + 1}</span>
                    <span className="study-stage-body"><strong>{stage.label}</strong><small>{stage.detail}</small></span>
                  </li>
                ))}
              </ol>
              <div className="cockpit-strip" aria-label="학습 콕핏 요약">
                <div className="cockpit-metric">
                  <span className="cockpit-label">다음 일정</span>
                  <strong>{cockpit.next ? (cockpit.next.status === "ongoing" ? "진행 중" : ddayLabel(cockpit.next.daysLeft)) : "미설정"}</strong>
                  <span className="cockpit-detail">{cockpit.next ? `${cockpit.next.label} · ${cockpit.next.date}` : "아래 일정 카드에서 등록"}</span>
                </div>
                <div className="cockpit-metric">
                  <span className="cockpit-label">오늘 진행</span>
                  <strong><AnimatedNumber value={`${doneCount}/${queue.length}`} />개</strong>
                  <span className="cockpit-detail">남은 예상 {formatMinutes(remainingMinutes(queue))} · 공부 {cockpit.todayStudyMinutes}/{cockpit.dailyGoalMinutes}분</span>
                </div>
                <div className="cockpit-metric">
                  <span className="cockpit-label">연속 학습</span>
                  <strong><AnimatedNumber value={`${cockpit.streak}`} />일</strong>
                  <span className="cockpit-detail">오답 {cockpit.wrongCount}문항 · 카드 {cockpit.dueCardCount}장 대기</span>
                </div>
                <div className="cockpit-metric cockpit-balance">
                  <span className="cockpit-label">1·2차 균형</span>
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
              style={{ background: `conic-gradient(var(--gold) ${queuePercent * 3.6}deg, var(--line) 0deg)` }}>
              <span><AnimatedNumber value={`${queuePercent}`} />%</span>
            </div>
          </div>
          {cockpit.riskSubjects.length > 0 && (
            <div className="banner danger">
              과락 위험 과목: {cockpit.riskSubjects.join(", ")} — 오늘 미션과 큐에서 이 과목을 우선하세요.
            </div>
          )}
          <div className="section-head">
            <h3>오늘 큐</h3>
            <span className="muted">손잡이를 끌거나 키보드로 순서를 조정할 수 있습니다{queue.some((t) => t.carriedOver) ? " · 어제 과제는 이월로 표시됩니다" : ""}</span>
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
          {/* 배치 27 재배치: 보조 패널은 접이식 그룹으로 묶어 첫 화면 위계를 정리한다.
              카드 추가가 아니라 통합·이동이다. 일정 미설정 시 일정 그룹은 펼쳐 둔다. */}
          <details className="today-group">
            <summary>
              <span>오늘의 미션 · 스마트 세션</span>
              <span className="muted">기록 기반 미션과 1차·2차 균형 세션</span>
            </summary>
            <DailyMissions state={state} today={today} update={update} go={(t) => goTab(t as Tab)} />
            <SmartSession state={state} today={today} go={(t) => goTab(t as Tab)} />
          </details>
          <details className="today-group">
            <summary>
              <span>이번 주</span>
              <span className="muted">학습 배지 · 주간 리포트 · 7일 계획표</span>
            </summary>
            <div className="today-panels">
              <Batch26Panel state={state} today={today} />
              <WeeklyPlanner state={state} today={today} update={update} go={(t) => goTab(t)} />
            </div>
          </details>
          <details className="today-group" open={!cockpit.next || !!searchQuery}>
            <summary>
              <span>시험 일정 · 통합 검색</span>
              <span className="muted">{cockpit.next ? `다음 일정 ${cockpit.next.label}` : "일정을 등록하면 D-day가 표시됩니다"}</span>
            </summary>
            <div className="today-panels">
          <ScheduleCard state={state} today={today} update={update} />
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
                  onClick={() => goSearchHit(hit)}
                >
                  항목으로 이동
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
          </details>
          <details className="today-group">
            <summary>
              <span>빠른 메모 · 최근 활동</span>
              <span className="muted">메모 {(state.quickNotes ?? []).length}개</span>
            </summary>
            <div className="today-panels">
              <QuickNotes state={state} update={update} />
              <RecentActivity state={state} go={(t) => goTab(t as Tab)} />
            </div>
          </details>
          <p className="muted">
            완료 {doneCount} / {queue.length}개 ·
            데이터는 이 브라우저 IndexedDB에 저장됩니다. 백업·사용량 탭에서 주기적으로
            JSON을 내보내세요.
          </p>
        </section>
      )}
      {tab === "quiz" && <QuizTab state={state} update={update} searchTarget={searchTarget} />}
      {tab === "essay" && <EssayTab state={state} update={update} searchTarget={searchTarget} />}
      {tab === "calc" && <CalcTab state={state} update={update} />}
      {tab === "cards" && <CardsTab state={state} update={update} searchTarget={searchTarget} />}
      {tab === "law" && <LawTab state={state} update={update} searchTarget={searchTarget} />}
      {tab === "tutor" && <TutorTab state={state} update={update} />}
      {tab === "stats" && <StatsTab state={state} update={update} go={(t) => goTab(t as Tab)} />}
      {tab === "backup" && (
        <BackupTab state={state} update={update} limits={auth.limits} />
      )}
      </main>
      <FocusTimer update={update} />
      <Toaster position="top-center" richColors closeButton offset={72} mobileOffset={64} />
      <footer className="app-footer">
        감정평가사 학습 프로그램 · 데이터는 이 브라우저 IndexedDB에 저장됩니다
      </footer>
    </>
  );
}
