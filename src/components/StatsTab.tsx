"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { todayKey } from "@/lib/cards";
import { CALC_KIND_LABEL, type CalcKind } from "@/lib/calc";
import { formatClock } from "@/lib/training";
import { activityHeatmap, essayAverageRate, last7DaysActivity, localDateKey, pickMockQuestions, scoreMock, studyStreak, trendSeries, wrongReasonStats } from "@/lib/exam";
import TrendChart from "./TrendChart";
import WeaknessRadar from "./WeaknessRadar";
import { axisRates, essaySubjectRates, weakRubrics } from "@/lib/analysis";
import { focusPlan } from "@/lib/focus";
import { celebrate } from "@/lib/celebrate";
import { englishStatus, studySummary, weeklyBalance } from "@/lib/planner";
import { ENGLISH_PRESETS, ENGLISH_PRESETS_CHECKED_AT } from "@/lib/englishPresets";
import { readiness } from "@/lib/readiness";
import { dataQuality, weeklyReview } from "@/lib/review";
import { applyAttemptToWrongNotes, choiceOrder, subjectStats } from "@/lib/quiz";
import { isCorrectAnswer } from "@/lib/gichul";
import { originalGrade, originalGradeLabel } from "@/lib/batch71";
import { availableMockYears, yearMockSet } from "@/lib/batch77";
import { shouldClearDraft } from "@/lib/batch81";
import type { AppState, MockExamRecord, Question } from "@/lib/types";
import { uid, type Updater } from "./shared";
import {
  FIRST_MOCK_DRAFT_KEY, parseFirstMockDraft, resumableMockQuestions,
  serializeFirstMockDraft, type FirstMockDraft,
} from "@/lib/batch30";


/**
 * 배치 78: 연도 세트(최대 200문항) 문항 목록을 타이머 틱과 분리한다.
 * seconds 상태가 500ms마다 바뀌어도 답안이 안 바뀌면 목록은 다시 그리지 않는다.
 */
const MockQuestionList = memo(function MockQuestionList({
  exam, answers, mockSeed, onAnswer,
}: {
  exam: Question[];
  answers: Record<string, number>;
  mockSeed: number;
  onAnswer: (id: string, original: number) => void;
}) {
  return (
    <>
      <div className="row" role="navigation" aria-label="모의고사 문항 이동" style={{ flexWrap: "wrap" }}>
        {exam.map((q, i) => {
          const answered = answers[q.id] !== undefined;
          return (
            <button
              key={q.id}
              type="button"
              className={answered ? "primary" : "ghost"}
              aria-label={`${i + 1}번 문항으로 이동 (${answered ? "답함" : "미답"})`}
              onClick={() => document.getElementById(`mock-q-${q.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}
            >
              {i + 1}{answered ? "" : "·"}
            </button>
          );
        })}
      </div>
      {exam.map((q, i) => (
        <div key={q.id} id={`mock-q-${q.id}`} style={{ marginBottom: 16 }}>
          <p><span className="badge">{q.subject}</span> {i + 1}. {q.stem}</p>
          {choiceOrder(q.id, q.choices.length, mockSeed).map((original, display) => (
            <label key={original} style={{ display: "block" }}>
              <input
                type="radio"
                name={q.id}
                checked={answers[q.id] === original}
                onChange={() => onAnswer(q.id, original)}
              /> {display + 1}. {q.choices[original]}
            </label>
          ))}
        </div>
      ))}
    </>
  );
});

export default function StatsTab({ state, update, go }: { state: AppState; update: Updater; go?: (tab: string) => void }) {
  const [copied, setCopied] = useState(false);
  // 배치 48: 모의 타이머 초 단위 렌더에서 전체 재계산·차트 재생성을 막는다.
  const today = todayKey();
  const stats = useMemo(() => subjectStats(state.attempts, state.questions), [state.attempts, state.questions]);
  const activity = useMemo(() => last7DaysActivity(state, today), [state, today]);
  const reasons = useMemo(() => wrongReasonStats(state.wrongNotes, state.questions), [state.wrongNotes, state.questions]);
  const streak = useMemo(() => studyStreak(state, today), [state, today]);
  const heatmap = useMemo(() => activityHeatmap(state, today, 12), [state, today]);
  const derived = useMemo(() => ({
    readiness: readiness(state),
    focus: focusPlan(state, today),
    review: weeklyReview(state, today),
    issues: dataQuality(state, today),
    balance: weeklyBalance(state, today),
    english: englishStatus(state, today),
    summary: studySummary(state.studyLogs, today, state.studyGoals?.dailyMinutes ?? 60),
    weak: weakRubrics(state.answers),
    axis: axisRates(state.answers),
    essayRates: essaySubjectRates(state.essays, state.answers),
    trend: trendSeries(state, today, 28),
  }), [state, today]);
  const heatColors = ["var(--bg-subtle)", "#bfe3d2", "#7fc7a5", "#3d9a71", "#1f6b4a"];
  const maxActivity = Math.max(1, ...activity.map((d) => d.attempts));

  const [logForm, setLogForm] = useState({ subject: "민법", minutes: "60", memo: "" });
  const [mockLimit, setMockLimit] = useState(0); // 분, 0=제한 없음
  // 배치 77: 0=과목 균형 혼합 20문항, 그 외=해당 연도 공식 기출 실전 세트
  const [mockYear, setMockYear] = useState(0);
  const [examYear, setExamYear] = useState<{ year: number; excludedMissing: number } | null>(null);
  const mockYears = useMemo(() => availableMockYears(state.questions), [state.questions]);
  const [exam, setExam] = useState<Question[] | null>(null);
  // 1차 모의 진행 초안(배치 30): 탭 이동·새로고침에도 이어푼다.
  const [savedDraft, setSavedDraft] = useState<FirstMockDraft | null>(() =>
    typeof window === "undefined" ? null : parseFirstMockDraft(localStorage.getItem(FIRST_MOCK_DRAFT_KEY)),
  );
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const onMockAnswer = useCallback((id: string, original: number) => {
    setAnswers((a) => ({ ...a, [id]: original }));
  }, []);
  // 모의 보기 순서 씨앗(배치 37): 시작 시각에서 만들어 이어풀기에서도 같은 순서다.
  const [mockSeed, setMockSeed] = useState(1);
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  // 배치 70: 제출 직후 문항별 리뷰(내 답·정답·해설)와 틀린 문항만 보기.
  const [review, setReview] = useState<{
    questions: Question[];
    answers: Record<string, number>;
    record: MockExamRecord;
    seed: number;
  } | null>(null);
  const [wrongOnly, setWrongOnly] = useState(false);
  const submittedRef = useRef(false);
  // 배치 70: 네이티브 Fullscreen API 전체화면(미지원 브라우저에서는 버튼 숨김).
  const mockCardRef = useRef<HTMLDivElement | null>(null);
  // 0=미지원(버튼 숨김) 1=지원 2=전체화면 중. 서버 렌더는 0으로 맞춘다.
  const fullscreenState = useSyncExternalStore(
    (onChange) => {
      document.addEventListener("fullscreenchange", onChange);
      return () => document.removeEventListener("fullscreenchange", onChange);
    },
    () =>
      !document.fullscreenEnabled ||
      typeof document.documentElement.requestFullscreen !== "function"
        ? 0
        : document.fullscreenElement
          ? 2
          : 1,
    () => 0,
  );
  const fullscreenSupported = fullscreenState > 0;
  const isFullscreen = fullscreenState === 2;
  function toggleFullscreen() {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void mockCardRef.current?.requestFullscreen();
    } catch { /* 전체화면 거부 시에도 모의는 계속된다 */ }
  }
  // 실제 출제 풀 구성(배치 70): pickMockQuestions는 관련 자격(related)만 제외하고
  // 공식 기출·직접 작성 연습·직접 등록을 모두 포함한다. 안내 문구를 이 구성과 맞춘다.
  const mockPool = useMemo(() => {
    const pool = { total: 0, official: 0, sample: 0, user: 0, related: 0, missing: 0 };
    for (const q of state.questions) {
      if (q.source === "related") pool.related += 1;
      // 배치 71: 표·수식 누락 원본확인 문항은 모의 출제에서 제외한다.
      else if (originalGrade(q) === "missing") pool.missing += 1;
      else { pool.total += 1; pool[q.source] += 1; }
    }
    return pool;
  }, [state.questions]);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  useEffect(() => {
    // 제한 시간 종료 자동 제출은 미답 확인 없이 바로 제출한다(배치 70).
    if (exam && mockLimit > 0 && seconds >= mockLimit * 60) submitExam(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, exam, mockLimit]);

  const essayAvg = useMemo(() => essayAverageRate(state.answers), [state.answers]);

  const essayMocks = state.essayMocks ?? [];
  const calcAttempts = state.calcAttempts ?? [];
  const clozeAttempts = state.clozeAttempts ?? [];
  const calcRate =
    calcAttempts.length === 0
      ? null
      : Math.round(
          (calcAttempts.reduce((s, a) => s + a.correctSteps, 0) /
            Math.max(1, calcAttempts.reduce((s, a) => s + a.totalSteps, 0))) *
            100,
        );
  const clozeRate =
    clozeAttempts.length === 0
      ? null
      : Math.round(
          (clozeAttempts.reduce((s, a) => s + a.correct, 0) /
            Math.max(1, clozeAttempts.reduce((s, a) => s + a.total, 0))) *
            100,
        );

  function beginTimer(startedAtMs: number, elapsedSeconds = 0) {
    // 배치 74: 이어풀기는 누적 경과 초부터 다시 센다(자리 비운 시간 제외).
    startedAt.current = Date.now() - elapsedSeconds * 1000;
    void startedAtMs;
    setSeconds(elapsedSeconds);
    if (timer.current) clearInterval(timer.current);
    // 숨긴 탭에서 interval이 늦어져도 실제 경과 시간을 쓴다.
    timer.current = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt.current) / 1000)),
      500,
    );
  }

  function clearDraft(force = false) {
    // 배치 81: 다른 탭이 더 새로운 초안을 썼으면 지우지 않는다.
    if (!force) {
      const stored = parseFirstMockDraft(localStorage.getItem(FIRST_MOCK_DRAFT_KEY));
      const known = savedDraft?.savedAt ?? (examStartedAtRef.current
        ? new Date(examStartedAtRef.current).toISOString()
        : null);
      if (stored && !shouldClearDraft(stored.savedAt ?? stored.startedAt, known)) {
        setSavedDraft(stored);
        return;
      }
    }
    setSavedDraft(null);
    try { localStorage.removeItem(FIRST_MOCK_DRAFT_KEY); } catch { /* 무시 */ }
  }

  function startExam() {
    // 배치 81: 시작 전에 초안을 다시 읽어 다른 탭이 쓴 초안까지
    // 확인 대상에 넣는다(마운트 시점 값만 보지 않는다).
    const freshDraft = parseFirstMockDraft(localStorage.getItem(FIRST_MOCK_DRAFT_KEY));
    if (freshDraft) setSavedDraft(freshDraft);
    // 이어풀기 초안이 있으면 확인 없이 덮지 않는다(배치 31).
    if (freshDraft && !window.confirm("이어풀 수 있는 1차 모의고사 답안이 있습니다. 새로 시작하면 그 답안은 지워집니다. 계속할까요?")) return;
    if (freshDraft) clearDraft(true);
    const yearSet = mockYear > 0 ? yearMockSet(state.questions, mockYear) : null;
    const picked = yearSet ? yearSet.questions : pickMockQuestions(state.questions, 20, Date.now() % 100000);
    if (picked.length === 0) return;
    setExamYear(yearSet ? { year: yearSet.year, excludedMissing: yearSet.excludedMissing } : null);
    setMockSeed(Date.now() % 1000003);
    setReview(null);
    submittedRef.current = false;
    setExam(picked);
    setAnswers({});
    examStartedAtRef.current = Date.now();
    beginTimer(Date.now());
  }

  function resumeExam() {
    if (!savedDraft) return;
    const picked = resumableMockQuestions(savedDraft, state.questions);
    if (picked.length === 0) { clearDraft(); return; }
    setMockSeed(savedDraft.startedAt % 1000003);
    setReview(null);
    submittedRef.current = false;
    setExam(picked);
    setAnswers(savedDraft.answers);
    examStartedAtRef.current = savedDraft.startedAt;
    setMockLimit(savedDraft.limitMinutes);
    setExamYear(savedDraft.year ? { year: savedDraft.year, excludedMissing: savedDraft.excludedMissing ?? 0 } : null);
    // 구버전 초안은 마지막 저장 시점까지의 경과로 추정한다.
    const legacyMs = savedDraft.savedAt ? Date.parse(savedDraft.savedAt) - savedDraft.startedAt : 0;
    const legacyElapsed = Number.isFinite(legacyMs) ? Math.max(0, Math.floor(legacyMs / 1000)) : 0;
    beginTimer(savedDraft.startedAt, savedDraft.elapsedSeconds ?? legacyElapsed);
  }

  // 진행 중 답안을 초안으로 저장한다. 제출·취소하면 지운다.
  // 배치 74: 누적 경과 초도 함께 저장한다(5초 간격 갱신).
  const examStartedAtRef = useRef(0);
  useEffect(() => {
    if (!exam) return;
    if (!examStartedAtRef.current) examStartedAtRef.current = Date.now() - seconds * 1000;
    if (seconds % 5 !== 0 && Object.keys(answers).length === 0) return;
    const draft: FirstMockDraft = {
      questionIds: exam.map((q) => q.id),
      answers,
      limitMinutes: mockLimit,
      startedAt: examStartedAtRef.current,
      savedAt: new Date().toISOString(),
      elapsedSeconds: seconds,
      ...(examYear ? { year: examYear.year, excludedMissing: examYear.excludedMissing } : {}),
    };
    try { localStorage.setItem(FIRST_MOCK_DRAFT_KEY, serializeFirstMockDraft(draft)); } catch { /* 무시 */ }
  }, [exam, answers, mockLimit, seconds, examYear]);

  function submitExam(auto = false) {
    if (!exam || submittedRef.current) return;
    // 수동 제출 시 미답 문항이 있으면 확인을 받는다(배치 70).
    const unanswered = exam.filter((q) => answers[q.id] === undefined).length;
    if (!auto && unanswered > 0 &&
        !window.confirm(`아직 답하지 않은 문항이 ${unanswered}개 있습니다. 그대로 제출할까요?`)) return;
    submittedRef.current = true;
    if (timer.current) clearInterval(timer.current);
    const at = new Date().toISOString();
    const elapsed = Math.max(seconds, Math.floor((Date.now() - startedAt.current) / 1000));
    const record = scoreMock(exam, answers, elapsed, at, uid(), examYear ?? undefined);
    update((s) => {
      let notes = s.wrongNotes;
      const attempts = exam.map((q) => {
        const correct = isCorrectAnswer(q, answers[q.id]);
        notes = applyAttemptToWrongNotes(notes, q.id, correct, at);
        return { id: uid(), questionId: q.id, subject: q.subject, selected: answers[q.id] ?? -1, correct, at, source: q.source };
      });
      return { ...s, attempts: [...s.attempts, ...attempts], wrongNotes: notes, mockExams: [...(s.mockExams ?? []), record] };
    });
    // 제출 직후 문항별 리뷰를 보여준다(배치 70). 보기 순서는 시험 때와 같은 씨앗.
    setReview({ questions: exam, answers: { ...answers }, record, seed: mockSeed });
    setWrongOnly(false);
    setExam(null);
    clearDraft();
    void celebrate();
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <section className="tab-section">
      <h2>성적 분석·모의고사</h2>

      {(() => {
        const r = derived.readiness;
        return (
          <div className="card">
            <h3>1차·2차 균형 준비도 {r.score === null ? "" : `${r.score}점`}</h3>
            <div className="progress" style={{ height: 10 }} role="progressbar" aria-valuenow={r.score ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="균형 준비도">
              <div className="progress-fill" style={{ width: `${r.score ?? 0}%`, background: "var(--good)" }} />
            </div>
            <p>1차 {r.firstScore === null ? "기록 없음" : `${r.firstScore}점`} · 2차 {r.secondScore === null ? "기록 없음" : `${r.secondScore}점`}{r.weakestSubject ? ` · 가장 약한 과목 ${r.weakestSubject}` : ""}</p>
            <p className="muted">{r.recommendation}</p>
            <p className="muted">{r.sampleNote}</p>
            <h3>지금 집중할 과제</h3>
            <ul className="focus-list">
              {derived.focus.map((f) => (
                <li key={f.side + f.title} className="focus-item">
                  <span className="focus-item-main">
                    <span className="badge">{f.side}</span> <strong>{f.title}</strong>
                    <span className="muted"> — {f.detail}</span>
                  </span>
                  {go && <button type="button" className="ghost focus-go" onClick={() => go(f.tab)}>바로 가기</button>}
                </li>
              ))}
            </ul>
          </div>
        );
      })()}

      <WeaknessRadar state={state} />

      {/* 배치 30 통합: 보조 분석은 접이식 그룹으로 묶어 모의고사를 위로 당긴다.
          새 카드를 쌓지 않고 기존 카드를 접어 넣는다. */}
      <details className="today-group">
        <summary>
          <span>주간 회고 · 균형 · 영어 · 공부 시간</span>
          <span className="muted">회고 복사, 목표 조정, 영어 성적, 공부 기록</span>
        </summary>

      {(() => {
        const review = derived.review;
        const issues = derived.issues;
        return (
          <div className="card">
            <h3>주간 회고·다음 주 집중</h3>
            <ul>{review.focus.map((f) => <li key={f}>{f}</li>)}</ul>
            <div className="row">
              <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(review.markdown); setCopied(true); } catch { setCopied(false); } }}>
                {copied ? "복사됨" : "회고 마크다운 복사"}
              </button>
            </div>
            <h3>데이터 점검</h3>
            {issues.length === 0 ? <p className="muted">점검 항목이 없습니다. 데이터가 잘 갖춰져 있습니다.</p> : (
              <ul>
                {issues.map((i) => (
                  <li key={i.title}>
                    <strong>{i.level === "warn" ? <span className="badge danger">주의</span> : null} {i.title}</strong> — {i.detail}{" "}
                    {go && <button type="button" onClick={() => go(i.tab)}>바로 가기</button>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })()}

      {(() => {
        const balance = derived.balance;
        return (
          <div className="card">
            <h3>최근 7일 1차·2차 균형</h3>
            <p>1차 풀이 {balance.first}/{balance.firstGoal}문항 ({balance.firstRate}%) · 2차 답안 {balance.second}/{balance.secondGoal}문항 ({balance.secondRate}%)</p>
            <p className="muted">{balance.recommendation}</p>
            <div className="row">
              <label>주간 1차 목표 <input type="number" min={1} style={{ width: 90 }} value={balance.firstGoal} onChange={(e) => update((s) => ({ ...s, studyGoals: { ...s.studyGoals, weeklyFirst: Math.max(1, Number(e.target.value) || 1) } }))} /></label>
              <label>주간 2차 목표 <input type="number" min={1} style={{ width: 90 }} value={balance.secondGoal} onChange={(e) => update((s) => ({ ...s, studyGoals: { ...s.studyGoals, weeklySecond: Math.max(1, Number(e.target.value) || 1) } }))} /></label>
              <label>하루 목표(분) <input type="number" min={0} style={{ width: 90 }} value={state.studyGoals?.dailyMinutes ?? 60} onChange={(e) => update((s) => ({ ...s, studyGoals: { ...s.studyGoals, dailyMinutes: Math.max(0, Number(e.target.value) || 0) } }))} /></label>
            </div>
            <h3>영어 성적</h3>
            <p className="muted">{derived.english}</p>
            <p className="muted">
              기준점수 프리셋(시행령 별표 2, {ENGLISH_PRESETS_CHECKED_AT} 확인·응시 연도 공고 재확인).
              성적은 접수마감일 역산 5년이 되는 해 1월 1일 이후 실시·1차 시험일 전까지
              발표분이며, 시행기관 유효기간이 끝나기 전에 Q-Net 사전등록이 필요합니다.
            </p>
            <div className="row">
              {ENGLISH_PRESETS.map((preset) => (
                <button key={preset.test} type="button" className="ghost"
                  aria-label={`${preset.test} 기준 ${preset.target}점 적용`}
                  onClick={() => update((s) => ({ ...s, englishScore: { ...s.englishScore, test: preset.test, target: preset.target } }))}>
                  {preset.test} {preset.target}
                </button>
              ))}
            </div>
            <div className="row">
              <label>시험 <input style={{ width: 120 }} maxLength={50} placeholder="TOEIC 등" value={state.englishScore?.test ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, test: e.target.value || undefined } }))} /></label>
              <label>점수 <input type="number" style={{ width: 90 }} value={state.englishScore?.score ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, score: Number(e.target.value) || undefined } }))} /></label>
              <label>기준 점수 <input type="number" style={{ width: 90 }} value={state.englishScore?.target ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, target: Number(e.target.value) || undefined } }))} /></label>
              <label>유효기간 <input type="date" style={{ width: "auto" }} value={state.englishScore?.expiresAt ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, expiresAt: e.target.value || undefined } }))} /></label>
            </div>
          </div>
        );
      })()}

      {(() => {
        const summary = derived.summary;
        const logs = [...(state.studyLogs ?? [])].reverse().slice(0, 7);
        return (
          <div className="card">
            <h3>공부 시간 기록</h3>
            <p>
              오늘 {summary.todayMinutes}분 / 목표 {summary.dailyGoal}분 ({summary.todayRate}%) ·
              최근 7일 {summary.weekMinutes}분 · 이번 달 {summary.monthMinutes}분
            </p>
            <div className="progress" style={{ height: 8 }} role="progressbar" aria-valuenow={summary.todayRate} aria-valuemin={0} aria-valuemax={100} aria-label="오늘 공부 시간 목표 달성률">
              <div className="progress-fill" style={{ width: `${summary.todayRate}%`, background: "var(--gold)" }} />
            </div>
            {summary.bySubject.length > 0 && (
              <p className="muted">최근 7일 과목별 비중: {summary.bySubject.map((b) => `${b.subject} ${b.minutes}분(${b.share}%)`).join(" · ")}</p>
            )}
            <div className="row">
              <label>과목{" "}
                <select style={{ width: "auto" }} value={logForm.subject} onChange={(e) => setLogForm({ ...logForm, subject: e.target.value })}>
                  {["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학", "감정평가실무", "감정평가이론", "감정평가 및 보상법규", "영어", "기타"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>분 <input type="number" min={1} max={1440} style={{ width: 80 }} value={logForm.minutes} onChange={(e) => setLogForm({ ...logForm, minutes: e.target.value })} /></label>
              <label>메모 <input style={{ width: 160 }} maxLength={200} value={logForm.memo} onChange={(e) => setLogForm({ ...logForm, memo: e.target.value })} /></label>
              <button className="primary" onClick={() => {
                const minutes = Math.min(1440, Math.max(0, Math.floor(Number(logForm.minutes) || 0)));
                if (!minutes) return;
                update((s) => ({ ...s, studyLogs: [...(s.studyLogs ?? []), { id: uid(), date: todayKey(), subject: logForm.subject, minutes, memo: logForm.memo.trim() || undefined }] }));
                setLogForm({ ...logForm, memo: "" });
              }}>오늘 공부 기록 추가</button>
            </div>
            {logs.length > 0 && (
              <table>
                <thead><tr><th>날짜</th><th>과목</th><th>시간</th><th>메모</th><th></th></tr></thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td>{l.date}</td><td>{l.subject}</td><td>{l.minutes}분</td><td className="muted">{l.memo ?? ""}</td>
                      <td><button className="ghost" aria-label="공부 기록 삭제" onClick={() => update((s) => ({ ...s, studyLogs: (s.studyLogs ?? []).filter((x) => x.id !== l.id) }))}>삭제</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })()}

      </details>

      <details className="today-group">
        <summary>
          <span>과목별 · 연속 학습 · 약점 · 추세 상세</span>
          <span className="muted">1차 정답률, 12주 히트맵, 2차 약점, 28일 추세</span>
        </summary>
      <div className="card">
        <h3>1차 과목별 정답률</h3>
        {stats.map((s) => (
          <div key={s.subject} style={{ marginBottom: 8 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span>{s.subject}</span>
              <span className="muted">
                {s.accuracy === null ? "풀이 없음" : `${s.correct}/${s.total} · ${s.accuracy}%`}
                {s.failRisk ? " · 과락 위험" : ""}
              </span>
            </div>
            <div className="progress" style={{ height: 8 }} role="progressbar" aria-valuenow={s.accuracy ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.subject} 정답률`}>
              <div className="progress-fill" style={{ width: `${s.accuracy ?? 0}%`, background: s.failRisk ? "var(--danger)" : "var(--good)" }} />
            </div>
          </div>
        ))}
        <p className="muted">2차 논술 평균 득점률: {essayAvg === null ? "채점 기록 없음" : `${essayAvg}%`}</p>
      </div>

      <div className="card">
        <h3>학습 연속 {streak}일 · 최근 12주</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 3 }} role="img" aria-label={`최근 12주 학습 활동, 연속 ${streak}일`}>
          {heatmap.map((c) => (
            <div key={c.date} title={`${c.date} · 활동 ${c.count}건`} style={{ aspectRatio: "1", borderRadius: 2, background: heatColors[c.level] }} />
          ))}
        </div>
        <p className="muted">1차 풀이, 논술 답안, 계산·빈칸 연습, 오늘 큐 완료를 합산합니다. 칸이 진할수록 활동이 많습니다. 오늘 활동 {heatmap[heatmap.length - 1]?.count ?? 0}건.</p>
        <div className="row" aria-hidden="true">
          <span className="muted">적음</span>
          {heatColors.map((c, i) => (
            <span key={i} style={{ width: 12, height: 12, borderRadius: 2, background: c, display: "inline-block" }} />
          ))}
          <span className="muted">많음</span>
        </div>
        {/* 배치 70: 히트맵 색상만으로는 읽을 수 없어 날짜별 건수 표를 대안으로 둔다. */}
        <details>
          <summary>날짜별 활동 건수 표로 보기</summary>
          <table>
            <caption className="muted">최근 12주 날짜별 학습 활동 건수</caption>
            <thead><tr><th scope="col">날짜</th><th scope="col">활동 건수</th></tr></thead>
            <tbody>
              {[...heatmap].reverse().map((c) => (
                <tr key={c.date}><td>{c.date}</td><td>{c.count}건</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>

      <div className="card">
        <h3>2차 약점 분석</h3>
        {(() => { const weak = derived.weak; const ax = derived.axis;
          return weak.length === 0 ? <p className="muted">채점 기록이 쌓이면 항목별 약점이 표시됩니다.</p> : (<>
            <p className="muted">법령 근거 {ax.law ?? "-"}% · AI 판단 {ax.ai ?? "-"}% (누적 득점률, 조정 점수 반영)</p>
            {derived.essayRates.map((s) => (
              <div key={s.subject} style={{ marginBottom: 8 }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span>{s.subject}</span>
                  <span className="muted">{s.rate === null ? "채점 없음" : `${s.rate}% · ${s.count}회 채점`}</span>
                </div>
                <div className="progress" style={{ height: 8 }} role="progressbar" aria-valuenow={s.rate ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.subject} 득점률`}>
                  <div className="progress-fill" style={{ width: `${s.rate ?? 0}%`, background: "var(--gold)" }} />
                </div>
              </div>
            ))}
            <ul>{weak.map((w) => <li key={w.axis+w.name}>{w.name} — {w.rate}% ({w.count}회 채점)</li>)}</ul>
          </>); })()}
      </div>
      <div className="card">
        <h3>최근 28일 추세</h3>
        <TrendChart points={derived.trend} />
      </div>

      <div className="card">
        <h3>최근 7일 풀이</h3>
        <div className="row" style={{ alignItems: "flex-end", gap: 12 }}>
          {activity.map((d) => (
            <div key={d.date} style={{ textAlign: "center" }}>
              <div style={{ height: 60, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                <div style={{ width: 22, height: Math.max(3, (d.attempts / maxActivity) * 60), background: "var(--good)", borderRadius: 3 }} />
              </div>
              <div className="muted">{d.date.slice(5)}</div>
              <div className="muted">{d.correct}/{d.attempts}</div>
            </div>
          ))}
        </div>
        {reasons.length > 0 && (
          <p className="muted">오답 이유: {reasons.map((r) => `${r.reason} ${r.count}건`).join(" · ")}</p>
        )}
      </div>

      <div className="card">
        <h3>2차 모의고사·계산·빈칸 학습</h3>
        <p className="muted">
          2차 모의고사 {essayMocks.length}회
          {essayMocks.length > 0 &&
            ` · 최근 ${essayMocks[essayMocks.length - 1].totalScore}/${essayMocks[essayMocks.length - 1].maxScore}점 (${formatClock(essayMocks[essayMocks.length - 1].seconds)} 소요)`}
          {" · "}계산 연습 {calcAttempts.length}문제
          {calcRate !== null && ` (단계 정답률 ${calcRate}%)`}
          {" · "}법규 빈칸 {clozeAttempts.length}회
          {clozeRate !== null && ` (정답률 ${clozeRate}%)`}
        </p>
        {calcAttempts.length > 0 && (
          <p className="muted">
            유형별 계산:{" "}
            {(Object.keys(CALC_KIND_LABEL) as CalcKind[])
              .map((kind) => {
                const mine = calcAttempts.filter((a) => a.kind === kind);
                if (mine.length === 0) return null;
                const rate = Math.round(
                  (mine.reduce((s, a) => s + a.correctSteps, 0) /
                    Math.max(1, mine.reduce((s, a) => s + a.totalSteps, 0))) *
                    100,
                );
                return `${CALC_KIND_LABEL[kind]} ${mine.length}문제·${rate}%`;
              })
              .filter(Boolean)
              .join(" / ")}
          </p>
        )}
      </div>

      </details>

      <div className="card" ref={mockCardRef}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3>1차 모의고사{mockYear > 0 ? ` (${mockYear}년 실전 세트)` : " (최대 20문항, 과목 균형)"}</h3>
          {fullscreenSupported && (
            <button type="button" className="ghost" onClick={toggleFullscreen} aria-pressed={isFullscreen}>
              {isFullscreen ? "전체화면 종료" : "전체화면"}
            </button>
          )}
        </div>
        {!exam && review && (
          <div>
            <h3>모의고사 리뷰{review.record.year ? ` (${review.record.year}년 실전 세트)` : ""} — {review.record.correct}/{review.record.total}문항 정답
              ({review.record.total ? Math.round((review.record.correct / review.record.total) * 100) : 0}점)</h3>
            <p className="muted">
              과목별: {review.record.bySubject.map((b) => `${b.subject} ${b.correct}/${b.total}`).join(" · ")}
              {" · "}소요 {Math.floor(review.record.seconds / 60)}분 {review.record.seconds % 60}초
            </p>
            <div className="row">
              <label>
                <input type="checkbox" checked={wrongOnly} onChange={(e) => setWrongOnly(e.target.checked)} />
                {" "}틀린 문항만 보기 ({review.questions.filter((q) => !isCorrectAnswer(q, review.answers[q.id])).length}문항)
              </label>
              <button type="button" className="ghost" onClick={() => setReview(null)}>리뷰 닫기</button>
            </div>
            {review.questions.map((q, i) => {
              const mine = review.answers[q.id];
              const correct = isCorrectAnswer(q, mine);
              if (wrongOnly && correct) return null;
              const order = choiceOrder(q.id, q.choices.length, review.seed);
              const displayNo = (original: number) => order.indexOf(original) + 1;
              const accepted = q.acceptedAnswers?.length ? q.acceptedAnswers : [q.answerIndex];
              return (
                <div key={q.id} style={{ marginBottom: 16 }}>
                  <p>
                    <span className="badge">{q.subject}</span> {i + 1}. {q.stem}{" "}
                    {correct ? <span className="badge good">정답</span> : <span className="badge danger">오답</span>}
                    {q.needsOriginal && (
                      <> <span className="badge law">{originalGradeLabel(originalGrade(q)) || "원본확인 필요"}</span></>
                    )}
                  </p>
                  <p className="muted" style={{ marginBottom: 0 }}>
                    내 답: {mine === undefined ? "미답" : `${displayNo(mine)}. ${q.choices[mine]}`}
                    <br />
                    정답: {accepted.map((a) => `${displayNo(a)}. ${q.choices[a]}`).join(" / ")}
                    {accepted.length > 1 ? " (복수 정답 인정)" : ""}
                  </p>
                  {q.explanation && <p className="muted" style={{ marginTop: 4 }}>해설: {q.explanation}</p>}
                </div>
              );
            })}
            {wrongOnly && review.questions.every((q) => isCorrectAnswer(q, review.answers[q.id])) && (
              <p className="muted">틀린 문항이 없습니다. 전부 맞혔습니다.</p>
            )}
          </div>
        )}
        {!exam ? (
          <>
            <p className="muted">
              {mockYear > 0 ? (() => { const y = mockYears.find((v) => v.year === mockYear); return <>{mockYear}년 공식 기출 실전 세트 {y?.total ?? 0}문항을 과목·번호 순으로 냅니다{y && y.excludedMissing > 0 ? `. 표·수식이 비어 원본 없이 풀 수 없는 ${y.excludedMissing}문항은 제외해 분모가 그만큼 줄어듭니다` : ""}. </>; })() : <>출제 풀 {mockPool.total}문항(공식 기출 {mockPool.official} · 직접 작성 연습 {mockPool.sample} · 직접 등록 {mockPool.user})에서
              과목 균형으로 최대 20문항을 냅니다. 관련 자격 기출 {mockPool.related}문항과 표·수식이 비어 있는 원본확인 {mockPool.missing}문항은 출제에서 제외합니다. </>}
              제출하면 오답 노트와 성적에 반영됩니다. 과목 40점 미만은 과락, 평균 60점 이상이 합격선 기준입니다(응시 연도 공고 확인).
            </p>
            {savedDraft && resumableMockQuestions(savedDraft, state.questions).length > 0 && (
              <div className="banner" role="status">
                진행 중이던 1차 모의고사가 있습니다({Object.keys(savedDraft.answers).length}/
                {resumableMockQuestions(savedDraft, state.questions).length}문항 답함).{" "}
                <button type="button" className="primary" onClick={resumeExam}>이어풀기</button>{" "}
                <button type="button" className="ghost" onClick={() => clearDraft()}>초안 버리기</button>
              </div>
            )}
            <div className="row">
              <label>세트{" "}
                <select style={{ width: "auto" }} value={mockYear} onChange={(e) => { const y = Number(e.target.value); setMockYear(y); if (y > 0) setMockLimit(200); }} aria-label="1차 모의고사 세트">
                  <option value={0}>혼합 20문항</option>
                  {mockYears.map((y) => (
                    <option key={y.year} value={y.year}>{y.year}년 실전 {y.total}문항{y.excludedMissing > 0 ? ` (제외 ${y.excludedMissing})` : ""}</option>
                  ))}
                </select>
              </label>
              <label>제한 시간{" "}
                <select style={{ width: "auto" }} value={mockLimit} onChange={(e) => setMockLimit(Number(e.target.value))} aria-label="1차 모의고사 제한 시간">
                  <option value={0}>제한 없음</option><option value={20}>20분</option><option value={40}>40분</option><option value={80}>80분</option><option value={120}>120분</option><option value={200}>200분 (연도 세트 실전)</option>
                </select>
              </label>
              <button className="primary" onClick={startExam} disabled={mockPool.total === 0}>모의고사 시작</button>
            </div>
            {(state.mockExams ?? []).length > 0 && (
              <table>
                <thead><tr><th scope="col">일시</th><th scope="col">점수</th><th scope="col">평균·과락 판정</th><th scope="col">과목별</th><th scope="col">소요</th></tr></thead>
                <tbody>
                  {[...(state.mockExams ?? [])].reverse().slice(0, 5).map((m) => {
                    const avg = m.total ? Math.round((m.correct / m.total) * 100) : 0;
                    const failed = m.bySubject.filter((b) => b.total > 0 && (b.correct / b.total) * 100 < 40);
                    return (
                    <tr key={m.id}>
                      <td>{localDateKey(m.at)}{m.year ? ` · ${m.year}년 세트` : ""}</td>
                      <td>{m.correct}/{m.total}</td>
                      <td>{avg}점 · {failed.length > 0 ? `과락 위험 ${failed.map((b) => b.subject).join(", ")}` : avg >= 60 ? "합격선 이상" : "평균 60점 미만"}</td>
                      <td className="muted">{m.bySubject.map((b) => `${b.subject} ${b.correct}/${b.total}`).join(" · ")}</td>
                      <td>{Math.floor(m.seconds / 60)}분 {m.seconds % 60}초</td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <>
            <p><strong>경과 {mm}:{ss}</strong>{mockLimit > 0 && <> · 제한 {mockLimit}분 (종료 시 자동 제출)</>} · 답한 문항 {Object.keys(answers).length}/{exam.length}
              {exam.length - Object.keys(answers).length > 0 && <> · 미답 {exam.length - Object.keys(answers).length}문항</>}</p>
            <MockQuestionList exam={exam} answers={answers} mockSeed={mockSeed} onAnswer={onMockAnswer} />
            <button className="primary" onClick={() => submitExam()}>제출하고 채점</button>{" "}
            <button className="ghost" onClick={() => {
              if (Object.keys(answers).length > 0 && !window.confirm("모의고사를 취소할까요? 답한 내용은 기록되지 않습니다.")) return;
              if (timer.current) clearInterval(timer.current);
              setExam(null);
              clearDraft();
            }}>취소</button>
          </>
        )}
      </div>
    </section>
  );
}
