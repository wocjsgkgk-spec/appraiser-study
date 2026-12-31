"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  activeWrongQuestions,
  applyAttemptToWrongNotes,
  choiceOrder,
  resolveAcceptedAnswers,
  subjectStats,
  uncertainQuestions,
  unitStats,
  wrongToCard,
} from "@/lib/quiz";
import {
  quizFilterSummary,
  quizPool,
  quizProgressPercent,
  quizSessionSummary,
  type QuizMode,
} from "@/lib/batch39";
import { todayKey } from "@/lib/cards";
import { SUBJECTS_1, WRONG_REASONS, type AppState, type Confidence, type Question, type Subject1, type WrongReason } from "@/lib/types";

const CONFIDENCE_LABEL: Record<Confidence, string> = { sure: "확실", vague: "애매", guess: "찍음" };
import { uid, type Updater } from "./shared";
import { addPackTombstone, type SearchTarget } from "@/lib/batch48";
import Markdown from "./Markdown";
import { acceptedAnswerLabel, isCorrectAnswer } from "@/lib/gichul";
import {
  applyExplanationFilter,
  explanationCoverage,
  explanationFilterLabel,
  type ExplanationFilter,
} from "@/lib/explanation";
import { explanationQuality } from "@/lib/batch62";
import { explanationFilterApplies, searchTargetPool, unitOptionsForPool } from "@/lib/batch63";
import { reconcileQuizFilters } from "@/lib/batch64";
import { applyOriginalFilter, originalGrade, originalGradeLabel, type OriginalFilter, type QuizIntentMode } from "@/lib/batch71";
import { matchesStatuteKeyword } from "@/lib/batch82";
import { loadTabWorkState, saveTabWorkState } from "@/lib/batch72";
import { loadFormDraft } from "@/lib/batch73";
import { useFormDraftSaver } from "./useFormDraft";

type Mode = QuizMode;

export default function QuizTab({
  state,
  update,
  searchTarget,
  intent,
}: {
  state: AppState;
  update: Updater;
  searchTarget?: SearchTarget | null;
  intent?: { mode: QuizIntentMode; nonce: number; keyword?: string } | null;
}) {
  // 배치 72: 탭을 옮겼다 돌아와도 모드·필터·위치를 잇는다(기기 로컬).
  // 딥링크 의도·검색 이동은 아래 렌더 조정에서 이 복원값을 덮는다.
  const [restoredQuiz] = useState(() => loadTabWorkState().quiz);
  const validModes: string[] = ["all", "wrong", "bookmark", "random", "uncertain", "related", ...SUBJECTS_1];
  const [mode, setMode] = useState<Mode>(
    restoredQuiz && validModes.includes(restoredQuiz.mode) ? (restoredQuiz.mode as Mode) : "all",
  );
  const [index, setIndex] = useState(restoredQuiz?.index ?? 0);
  const [picked, setPicked] = useState<number | null>(null);
  const [pickedQuestionId, setPickedQuestionId] = useState<string | null>(null);
  // 배치 73: 작성 중 폼 초안을 기기 로컬에 보관해 탭 이동·새로고침에도 잇는다.
  const [restoredForm] = useState(() => loadFormDraft("quiz"));
  const [showForm, setShowForm] = useState(Boolean(restoredForm));
  const parseQuizForm = (fields: Record<string, unknown>) => {
    const f = fields;
    return {
      subject: (SUBJECTS_1 as readonly string[]).includes(String(f.subject)) ? (f.subject as Subject1) : ("민법" as Subject1),
      stem: typeof f.stem === "string" ? f.stem : "",
      choices: Array.isArray(f.choices) ? [...f.choices.map(String), "", "", "", "", ""].slice(0, 5) : ["", "", "", "", ""],
      answerIndex: typeof f.answerIndex === "number" ? Math.min(4, Math.max(0, f.answerIndex)) : 0,
      explanation: typeof f.explanation === "string" ? f.explanation : "",
      unit: typeof f.unit === "string" ? f.unit : "",
      year: typeof f.year === "string" ? f.year : "",
      difficulty: (["", "하", "중", "상"].includes(String(f.difficulty)) ? f.difficulty : "") as "" | "하" | "중" | "상",
      acceptedAnswers: Array.isArray(f.acceptedAnswers) ? f.acceptedAnswers.filter((n): n is number => typeof n === "number") : [] as number[],
    };
  };
  const [form, setForm] = useState(() => parseQuizForm(restoredForm?.fields ?? {}));
  const [editingId, setEditingId] = useState<string | null>(
    restoredForm?.editingId && state.questions.some((q) => q.id === restoredForm.editingId)
      ? restoredForm.editingId : null,
  );
  // 배치 74: 마운트 첫 저장 건너뜀 + 다중 탭 초안 가드(배너).
  const { conflictBanner: formConflictBanner, clearDraft: clearFormDraftGuarded } = useFormDraftSaver({
    kind: "quiz",
    fields: { ...form },
    meaningful: Boolean(form.stem.trim() || form.choices.some((c) => c.trim()) || form.explanation.trim() || form.unit.trim() || form.year.trim()),
    editingId,
    restoredSavedAt: restoredForm?.savedAt ?? "",
    applyStored: (draft) => {
      setForm(parseQuizForm(draft.fields));
      setEditingId(draft.editingId && state.questions.some((q) => q.id === draft.editingId) ? draft.editingId : null);
      setShowForm(true);
    },
  });
  const [confidence, setConfidence] = useState<Confidence>("sure");
  const [unitFilter, setUnitFilter] = useState(restoredQuiz?.unitFilter ?? "");
  // 배치 61: 해설 메모 유무 필터(모든 모드에 똑같이 적용).
  const [explanationFilter, setExplanationFilter] = useState<ExplanationFilter>(
    (["all", "with", "without", "thin"].includes(restoredQuiz?.explanationFilter ?? "") ? restoredQuiz!.explanationFilter : "all") as ExplanationFilter,
  );
  // 배치 71: 원본확인 문항 필터(표·수식 누락만/전부/제외).
  const [originalFilter, setOriginalFilter] = useState<OriginalFilter>(
    (["all", "only", "exclude", "missingOnly"].includes(restoredQuiz?.originalFilter ?? "") ? restoredQuiz!.originalFilter : "all") as OriginalFilter,
  );
  const [yearFilter, setYearFilter] = useState(restoredQuiz?.yearFilter ?? "");
  // 배치 82: 조문에서 넘어온 관련 기출 키워드 필터.
  const [keywordFilter, setKeywordFilter] = useState("");
  const [shuffleSeed, setShuffleSeed] = useState(1);
  // 보기 순서 섞기(배치 37): 세션마다 씨앗이 바뀌어 정답 위치를 외우지 못하게 한다.
  const [shuffleChoices, setShuffleChoices] = useState(true);
  const [choiceSeed] = useState(() => Date.now() % 1000003);
  const startedAtRef = useRef(0);
  const [message, setMessage] = useState("");
  // 배치 39: 이번 접속에서 푼 세션 성적(새로고침하면 초기화되는 표시용).
  const [session, setSession] = useState({ total: 0, correct: 0 });

  const wrongQs = useMemo(
    () => activeWrongQuestions(state.questions, state.wrongNotes),
    [state.questions, state.wrongNotes],
  );
  const bookmarkQs = state.questions.filter((q) => q.bookmarked);
  const uncertainQs = uncertainQuestions(state.questions, state.wrongNotes);
  // 배치 70: 관련 자격 오답은 오답·애매 모드에서 빼고 관련 자격 모드에서만 푼다.
  const relatedWrongCount = state.questions.filter(
    (q) => q.source === "related" &&
      state.wrongNotes.some((n) => n.questionId === q.id && !n.graduated),
  ).length;
  const editingQuestion = editingId
    ? state.questions.find((q) => q.id === editingId)
    : undefined;
  // 배치 63: 단원·연도 옵션은 지금 모드의 풀에서만 만든다(관련 자격 단원 혼합 방지).
  const modeBasePool = quizPool({
    mode, questions: state.questions, wrong: wrongQs, bookmark: bookmarkQs,
    uncertain: uncertainQs, unitFilter: "", yearFilter: "", shuffleSeed,
  });
  const units = unitOptionsForPool(modeBasePool);
  const years = [...new Set(modeBasePool.map((q) => q.year).filter(Boolean))] as number[];
  // 배치 64: 모드 전환으로 새 풀에 없는 단원·연도 필터가 남으면 자동 해제한다
  // (0문항 빈 화면·빈 select 방지).
  const reconciled = reconcileQuizFilters(
    unitFilter || "all", yearFilter || "all", units, years.map(String),
  );
  if ((reconciled.unit === "all" ? "" : reconciled.unit) !== unitFilter) {
    setUnitFilter(reconciled.unit === "all" ? "" : reconciled.unit);
    setIndex(0);
  }
  if ((reconciled.year === "all" ? "" : reconciled.year) !== yearFilter) {
    setYearFilter(reconciled.year === "all" ? "" : reconciled.year);
    setIndex(0);
  }
  // 배치 39: 단원·연도 필터를 모든 모드에 똑같이 적용한다.
  let pool: Question[] = applyOriginalFilter(applyExplanationFilter(
    quizPool({
      mode,
      questions: state.questions,
      wrong: wrongQs,
      bookmark: bookmarkQs,
      uncertain: uncertainQs,
      unitFilter,
      yearFilter,
      shuffleSeed,
    }),
    // 배치 63: 해설 메모는 공식 기출 기준이라 관련 자격 모드에서는 적용하지 않는다.
    explanationFilterApplies(mode) ? explanationFilter : "all",
  ), originalFilter);
  if (keywordFilter) pool = pool.filter((q) => matchesStatuteKeyword(q, keywordFilter));
  // 배치 68: 오답 졸업·북마크 해제 등으로 현재 문제가 풀에서 빠져도
  // 정답·해설을 볼 때까지는 풀에 남긴다(다음 문제로 넘어가면 자연히 빠진다).
  if (pickedQuestionId && !pool.some((q) => q.id === pickedQuestionId)) {
    const pickedQ = state.questions.find((q) => q.id === pickedQuestionId);
    if (pickedQ) pool.splice(Math.min(index, pool.length), 0, pickedQ);
  }
  // 배치 72: 복원 위치는 인덱스가 아니라 문제 id로 맞춘다(풀 변동 대비).
  const [restoredJumpDone, setRestoredJumpDone] = useState(false);
  if (!restoredJumpDone && restoredQuiz?.questionId && pool.length > 0) {
    setRestoredJumpDone(true);
    const at = pool.findIndex((q) => q.id === restoredQuiz.questionId);
    if (at >= 0 && at !== index) setIndex(at);
  }
  const coverage = explanationCoverage(state.questions);
  const quality = explanationQuality(state.questions);
  const current = pool[Math.min(index, Math.max(0, pool.length - 1))];
  // 표시 순서대로의 원래 보기 번호. 기록은 원래 번호로 남는다.
  const order = current
    ? shuffleChoices
      ? choiceOrder(current.id, current.choices.length, choiceSeed)
      : current.choices.map((_, i) => i)
    : [];
  // 오답 졸업 등으로 현재 문제가 바뀌면 이전 선택 표시가 새 문제에 남지 않게 한다.
  const pickedForCurrent = picked !== null && pickedQuestionId === current?.id ? picked : null;
  const currentId = current?.id;
  // 배치 48: 검색 결과에서 오면 그 문제를 바로 연다(렌더 중 상태 조정).
  const [seenTargetNonce, setSeenTargetNonce] = useState(0);
  if (searchTarget && searchTarget.tab === "quiz" && seenTargetNonce !== searchTarget.nonce) {
    setSeenTargetNonce(searchTarget.nonce);
    // 배치 63: 관련 자격 기출은 관련 풀 기준으로 연다(전체 풀 인덱스 어긋남 수정).
    const target = searchTargetPool(state.questions, searchTarget.id);
    if (target && target.index >= 0) {
      setMode(target.mode);
      setUnitFilter("");
      setYearFilter("");
      setExplanationFilter("all");
      // 배치 74: 원본확인 필터가 남아 검색한 문제가 풀에서 빠지지 않게 한다.
      setOriginalFilter("all");
      setIndex(target.index);
      setPicked(null);
      setPickedQuestionId(null);
      setMessage("검색한 문제를 열었습니다.");
    }
  }
  // 배치 71: 오늘 큐·해시 딥링크가 지정한 모드로 바로 연다.
  const [seenIntentNonce, setSeenIntentNonce] = useState(0);
  if (intent && seenIntentNonce !== intent.nonce) {
    setSeenIntentNonce(intent.nonce);
    setMode(intent.mode);
    setUnitFilter("");
    setYearFilter("");
    setExplanationFilter("all");
    setOriginalFilter("all");
    setKeywordFilter(intent.keyword ?? "");
    setIndex(0);
    setPicked(null);
    setPickedQuestionId(null);
    setMessage(intent.keyword ? `조문 관련 기출만 풉니다: ${intent.keyword}` : intent.mode === "wrong" ? "오늘 복습 기한이 된 오답부터 풉니다. 기한 순으로 정렬돼 있습니다." : "");
  }
  useEffect(() => { startedAtRef.current = Date.now(); }, [currentId, mode]);
  useEffect(() => {
    saveTabWorkState({ quiz: { mode, unitFilter, yearFilter, explanationFilter, originalFilter, index, questionId: currentId ?? null } });
  }, [mode, unitFilter, yearFilter, explanationFilter, originalFilter, index, currentId]);
  const stats = subjectStats(state.attempts, state.questions);

  function pick(choice: number) {
    if (!current || pickedForCurrent !== null) return;
    setPicked(choice);
    setPickedQuestionId(current.id);
    const correct = isCorrectAnswer(current, choice);
    setSession((prev) => ({ total: prev.total + 1, correct: prev.correct + (correct ? 1 : 0) }));
    const at = new Date().toISOString();
    const seconds = startedAtRef.current ? Math.max(0, Math.round((new Date(at).getTime() - startedAtRef.current) / 1000)) : undefined;
    update((s) => ({
      ...s,
      attempts: [
        ...s.attempts,
        // 배치 70: 풀이 시점 출처 스냅샷을 함께 기록한다.
        { id: uid(), questionId: current.id, subject: current.subject, selected: choice, correct, at, confidence, seconds, source: current.source },
      ],
      wrongNotes: applyAttemptToWrongNotes(s.wrongNotes, current.id, correct, at, confidence),
    }));
  }

  function next() {
    setPicked(null);
    setPickedQuestionId(null);
    setConfidence("sure");
    setIndex((i) => (pool.length === 0 ? 0 : (i + 1) % pool.length));
  }

  function prev() {
    setPicked(null);
    setPickedQuestionId(null);
    setConfidence("sure");
    setIndex((i) => (pool.length === 0 ? 0 : (i - 1 + pool.length) % pool.length));
  }

  // 키보드: 1~5 보기 선택, Enter 다음 문제 (입력 중에는 무시)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (pickedForCurrent === null && ["1", "2", "3", "4", "5"].includes(e.key)) {
        const original = order[Number(e.key) - 1];
        if (original !== undefined) pick(original);
      } else if (pickedForCurrent !== null && e.key === "Enter") {
        next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // pick/next는 current·order·pool에만 의존한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, order, pickedForCurrent, pool.length]);

  function startEdit(q: Question) {
    setEditingId(q.id);
    setForm({
      subject: q.subject, stem: q.stem, choices: [...q.choices], answerIndex: q.answerIndex,
      explanation: q.explanation, unit: q.unit ?? "", year: q.year ? String(q.year) : "",
      difficulty: q.difficulty ?? "",
      acceptedAnswers: q.acceptedAnswers ? [...q.acceptedAnswers] : [],
    });
    setShowForm(true);
  }

  function wrongCard(q: Question) {
    const draft = wrongToCard(q);
    if (state.cards.some((c) => c.front === draft.front)) { setMessage("이미 이 오답의 암기 카드가 있습니다."); return; }
    update((s) => ({ ...s, cards: [...s.cards, { id: uid(), ...draft, intervalDays: 1, dueDate: todayKey(), reviews: 0, createdAt: new Date().toISOString() }] }));
    setMessage("오답을 암기 카드로 만들었습니다. 암기 카드 탭에서 복습하세요.");
  }

  function addQuestion() {
    if (!form.stem.trim() || form.choices.some((c) => !c.trim())) return;
    const original = editingId ? state.questions.find((q) => q.id === editingId) : undefined;
    const fields = {
      subject: form.subject,
      stem: form.stem.trim(),
      choices: form.choices.map((c) => c.trim()),
      answerIndex: form.answerIndex,
      explanation: form.explanation.trim(),
      unit: form.unit.trim() || undefined,
      year: Number(form.year) >= 1990 && Number(form.year) <= 2100 ? Math.floor(Number(form.year)) : undefined,
      difficulty: form.difficulty || undefined,
      // 배치 70: 정답을 바꾸면 옛 복수 정답 인정 목록을 비운다(판정 오염 방지).
      acceptedAnswers: original
        ? resolveAcceptedAnswers(original, form.answerIndex, form.acceptedAnswers)
        : undefined,
    };
    update((s) => ({
      ...s,
      questions: editingId
        ? s.questions.map((q) => (q.id === editingId ? { ...q, ...fields } : q))
        : [...s.questions, { id: uid(), ...fields, source: "user" as const, createdAt: new Date().toISOString() }],
    }));
    setForm({ ...form, stem: "", choices: ["", "", "", "", ""], explanation: "", unit: "", year: "", difficulty: "", acceptedAnswers: [] });
    setEditingId(null);
    clearFormDraftGuarded();
    setShowForm(false);
    setMessage(editingId ? "문제를 수정했습니다." : "문제를 등록했습니다.");
  }

  return (
    <section className="tab-section">
      <h2>1차 객관식</h2>
      {keywordFilter && (
        <p className="row" role="status">
          <span>조문 관련 기출 필터: <strong>{keywordFilter}</strong> · {pool.length}문항</span>
          <button className="ghost" onClick={() => { setKeywordFilter(""); setIndex(0); setPicked(null); setPickedQuestionId(null); }}>필터 해제</button>
        </p>
      )}
      {formConflictBanner}
      <details className="today-group quiz-filters">
        <summary>
          <span>풀기 모드 · 필터</span>
          <span className="muted">{quizFilterSummary({ mode, poolCount: pool.length, unitFilter, yearFilter, shuffleChoices })}{explanationFilter !== "all" && explanationFilterApplies(mode) ? ` · ${explanationFilterLabel(explanationFilter)}` : ""}</span>
        </summary>
      <div className="row segmented" role="group" aria-label="문제 풀기 모드">
        <button className="ghost" aria-pressed={mode === "all"} onClick={() => { setMode("all"); setIndex(0); setPicked(null); }}>
          전체 ({state.questions.filter((q) => q.source !== "related").length})
        </button>
        <button className="ghost" aria-pressed={mode === "wrong"} onClick={() => { setMode("wrong"); setIndex(0); setPicked(null); }}>
          오답만 다시 풀기 ({wrongQs.length})
        </button>
        <button className="ghost" aria-pressed={mode === "bookmark"} onClick={() => { setMode("bookmark"); setIndex(0); setPicked(null); }}>
          다시 볼 문제 ({bookmarkQs.length})
        </button>
        <button className="ghost" aria-pressed={mode === "uncertain"} onClick={() => { setMode("uncertain"); setIndex(0); setPicked(null); }}>
          애매했던 문제 ({uncertainQs.length})
        </button>
        <button className="ghost" aria-pressed={mode === "related"} onClick={() => { setMode("related"); setIndex(0); setPicked(null); }}>
          관련 자격 기출 ({state.questions.filter((q) => q.source === "related").length}{relatedWrongCount > 0 ? ` · 오답 ${relatedWrongCount}` : ""})
        </button>
        <button className="ghost" aria-pressed={mode === "random"} onClick={() => { setMode("random"); setShuffleSeed(Date.now() % 100000); setIndex(0); setPicked(null); }}>
          무작위
        </button>
        {SUBJECTS_1.map((s) => (
          <button key={s} className="ghost" aria-pressed={mode === s} onClick={() => { setMode(s); setIndex(0); setPicked(null); }}>
            {s}
          </button>
        ))}
        <button className="primary" onClick={() => setShowForm((v) => !v)}>
          기출 등록
        </button>
      </div>

      <div className="row">
        <label style={{ margin: 0 }}>단원{" "}
          <select style={{ width: "auto" }} value={unitFilter} onChange={(e) => { setUnitFilter(e.target.value); setIndex(0); }} aria-label="단원 필터">
            <option value="">전체</option>
            {units.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label style={{ margin: 0 }}>연도{" "}
          <select style={{ width: "auto" }} value={yearFilter} onChange={(e) => { setYearFilter(e.target.value); setIndex(0); }} aria-label="연도 필터">
            <option value="">전체</option>
            {years.sort((a, b) => b - a).map((y) => <option key={y} value={y}>{y}년</option>)}
          </select>
        </label>
        <label style={{ margin: 0 }}>해설{" "}
          <select style={{ width: "auto" }} value={explanationFilter} disabled={!explanationFilterApplies(mode)} onChange={(e) => { setExplanationFilter(e.target.value as ExplanationFilter); setIndex(0); setPicked(null); }} aria-label="해설 유무 필터">
            <option value="all">전체</option>
            <option value="with">해설 있는 기출만</option>
            <option value="without">해설 없는 기출만</option>
            <option value="thin">해설 보강 필요만</option>
          </select>
        </label>
        <label style={{ margin: 0 }}>원본확인{" "}
          <select style={{ width: "auto" }} value={originalFilter} onChange={(e) => { setOriginalFilter(e.target.value as OriginalFilter); setIndex(0); setPicked(null); }} aria-label="원본확인 필터">
            <option value="all">전체</option>
            <option value="exclude">원본확인 제외</option>
            <option value="only">원본확인만</option>
            <option value="missingOnly">표·수식 누락만</option>
          </select>
        </label>
        <label style={{ margin: 0, flex: "0 1 auto" }}>
          <input type="checkbox" checked={shuffleChoices}
            onChange={(e) => { setShuffleChoices(e.target.checked); setPicked(null); setPickedQuestionId(null); }} />{" "}
          보기 순서 섞기
        </label>
        {coverage.length > 0 && (
          <span className="muted explanation-coverage">공식 기출 해설 메모: {coverage.map((c) => `${c.subject} ${c.withMemo}/${c.total} (${c.percent}%)`).join(" · ")} · 실질 메모 {quality.substantive}문항, 보강 필요 {quality.thin}문항 · 직접 작성 메모이며 공식 해설이 아닙니다.</span>
        )}
        <span className="muted">등록 분포(감정평가사 문제 기준, 관련 자격 제외): {SUBJECTS_1.map((s) => `${s} ${state.questions.filter((q) => q.subject === s && q.source !== "related").length}`).join(" · ")}{shuffleChoices ? " · 보기 위치는 세션마다 섞입니다(위치 암기 방지)" : ""}</span>
      </div>
      </details>
      {message && <div className="banner" role="status">{message}</div>}

      {showForm && (
        <div className="card">
          <h3>{editingId ? "문제 수정" : "문제 등록"} (본인이 입력한 자료만 사용)</h3>
          {editingQuestion && (editingQuestion.source === "official" || editingQuestion.source === "related") && (
            <p className="banner" role="alert">
              {editingQuestion.source === "official" ? "공식 기출" : "관련 자격 기출"}을 수정하면 원본·최종정답과 달라질 수 있습니다.
              정답을 바꾸면 복수 정답 인정 목록은 초기화됩니다.
            </p>
          )}
          <label htmlFor="quiz-form-subject">과목</label>
          <select id="quiz-form-subject"
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value as Subject1 })}
          >
            {SUBJECTS_1.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <label htmlFor="quiz-form-stem">지문</label>
          <textarea id="quiz-form-stem" rows={3} maxLength={10000} value={form.stem} onChange={(e) => setForm({ ...form, stem: e.target.value })} />
          {form.choices.map((c, i) => (
            <div key={i}>
              <label htmlFor={`quiz-form-choice-${i}`}>보기 {i + 1}</label>
              <input id={`quiz-form-choice-${i}`}
                maxLength={2000}
                value={c}
                onChange={(e) => {
                  const choices = [...form.choices];
                  choices[i] = e.target.value;
                  setForm({ ...form, choices });
                }}
              />
            </div>
          ))}
          <label htmlFor="quiz-form-answer">정답</label>
          <select id="quiz-form-answer"
            value={form.answerIndex}
            onChange={(e) => setForm({ ...form, answerIndex: Number(e.target.value), acceptedAnswers: [] })}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n - 1}>{n}번</option>
            ))}
          </select>
          {editingQuestion?.acceptedAnswers?.length ? (
            <div className="row" role="group" aria-label="복수 정답 인정 보기">
              <span className="muted">복수·전원 정답 인정 보기(정답을 바꾸면 초기화):</span>
              {[0, 1, 2, 3, 4].map((n) => (
                <label key={n} style={{ margin: 0 }}>
                  <input type="checkbox" checked={form.acceptedAnswers.includes(n)}
                    onChange={(e) => setForm({
                      ...form,
                      acceptedAnswers: e.target.checked
                        ? [...form.acceptedAnswers, n].sort((a, b) => a - b)
                        : form.acceptedAnswers.filter((x) => x !== n),
                    })} /> {n + 1}번
                </label>
              ))}
            </div>
          ) : null}
          <label htmlFor="quiz-form-explanation">해설</label>
          <textarea id="quiz-form-explanation" rows={2} maxLength={10000} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />
          <div className="row">
            <label style={{ flex: 1 }}>단원<input maxLength={50} value={form.unit} placeholder="예: 물권 변동" onChange={(e) => setForm({ ...form, unit: e.target.value })} /></label>
            <label style={{ flex: 1 }}>출제 연도<input type="number" value={form.year} placeholder="예: 2025" onChange={(e) => setForm({ ...form, year: e.target.value })} /></label>
            <label style={{ flex: 1 }}>난이도
              <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as typeof form.difficulty })}>
                <option value="">미지정</option><option value="하">하</option><option value="중">중</option><option value="상">상</option>
              </select>
            </label>
          </div>
          <p><button className="primary" onClick={addQuestion}>{editingId ? "수정 저장" : "등록"}</button></p>
        </div>
      )}

      {current ? (
        <div className="card">
          <div className="row">
            <span className="badge">{current.subject}</span>
            {current.unit && <span className="badge accent">{current.unit}</span>}
            {current.year && <span className="badge">{current.year}년</span>}
            {current.difficulty && <span className="badge">난이도 {current.difficulty}</span>}
            {current.source === "sample" && <span className="badge">연습용 샘플(직접 작성)</span>}
            <span className="muted">{Math.min(index + 1, pool.length)} / {pool.length}</span>
            {session.total > 0 && (
              <span className="badge accent">이번 세션 {session.correct}/{session.total} 정답 ({quizSessionSummary(session.total, session.correct).rate}%)</span>
            )}
            <button
              className="ghost"
              aria-pressed={!!current.bookmarked}
              onClick={() =>
                update((s) => ({
                  ...s,
                  questions: s.questions.map((q) =>
                    q.id === current.id ? { ...q, bookmarked: !q.bookmarked } : q,
                  ),
                }))
              }
            >
              {current.bookmarked ? "다시 볼 문제 해제" : "다시 볼 문제로 표시"}
            </button>
            <button className="ghost" onClick={() => startEdit(current)}>문제 수정</button>
            {current.source !== "official" && current.source !== "related" && (<button
              className="danger"
              onClick={() => {
                if (!window.confirm("이 문제를 삭제할까요? 풀이 기록은 성적에 남습니다.")) return;
                update((s) => ({
                  ...s,
                  questions: s.questions.filter((q) => q.id !== current.id),
                  wrongNotes: s.wrongNotes.filter((n) => n.questionId !== current.id),
                  // 배치 79: 팩 연습 문제는 툼스톤으로 재적용 부활을 막는다.
                  packTombstones: addPackTombstone(s.packTombstones, current.id),
                }));
                setPicked(null);
                setPickedQuestionId(null);
                setIndex(0);
              }}
            >
              문제 삭제
            </button>)}
          </div>
          <div className="quiz-progress" role="progressbar" aria-label="현재 풀 진행률"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={quizProgressPercent(index, pool.length)}>
            <span style={{ width: `${quizProgressPercent(index, pool.length)}%` }} />
          </div>
          {current.source === "official" ? (
            <p className="muted"><span className="badge law">공식 기출</span> {current.year}년 제{current.examRound}회 {current.subject} {current.examNumber}번 · 최종정답 기준{current.needsOriginal ? ` · ${originalGradeLabel(originalGrade(current))}` : ""}</p>
          ) : current.source === "related" ? (
            <p className="muted"><span className="badge law">관련 자격 기출</span> {current.unit} {current.examNumber}번 · 감정평가사 기출이 아닙니다 · 최종정답 기준{current.needsOriginal ? ` · ${originalGradeLabel(originalGrade(current))}` : ""}</p>
          ) : current.source === "sample" ? (
            <p className="muted"><span className="badge">연습용</span> 직접 작성한 연습 문제입니다.</p>
          ) : null}
          <p className="question-stem">{current.stem}</p>
          {pickedForCurrent === null && (
            <div className="row" role="group" aria-label="확신도">
              <span className="muted">확신도:</span>
              {(Object.keys(CONFIDENCE_LABEL) as Confidence[]).map((c) => (
                <button key={c} className={confidence === c ? "primary" : "ghost"} aria-pressed={confidence === c} onClick={() => setConfidence(c)}>
                  {CONFIDENCE_LABEL[c]}
                </button>
              ))}
              <span className="muted">애매·찍음으로 맞혀도 오답 노트에 모입니다.</span>
            </div>
          )}
          {order.map((original, display) => (
            <button
              key={original}
              type="button"
              disabled={pickedForCurrent !== null}
              aria-label={`${display + 1}번 보기: ${current.choices[original]}${pickedForCurrent !== null && isCorrectAnswer(current, original) ? " (정답)" : pickedForCurrent === original ? " (내 선택, 오답)" : ""}`}
              className={
                "choice" +
                (pickedForCurrent !== null && isCorrectAnswer(current, original)
                  ? " correct"
                  : pickedForCurrent === original
                    ? " wrong"
                    : "")
              }
              onClick={() => pick(original)}
            >
              {display + 1}. {current.choices[original]}
            </button>
          ))}
          {pickedForCurrent !== null && (
            <div role="status">
              <p>
                {isCorrectAnswer(current, pickedForCurrent) ? (
                  confidence === "sure"
                    ? <span className="badge good">정답</span>
                    : <span className="badge law">정답이지만 {CONFIDENCE_LABEL[confidence]} — 오답 노트에 수집됨</span>
                ) : (
                  <span className="badge danger">오답 — 오답 노트에 자동 수집됨</span>
                )}{" "}
                <button className="ghost" onClick={() => wrongCard(current)}>암기 카드로 만들기</button>
              </p>
              <p className="muted">공식 정답: {acceptedAnswerLabel(current)}</p>
              {current.explanation && <div className="muted">해설:<Markdown text={current.explanation} /></div>}
              {current.sourceMemo && <p className="muted">{current.sourceMemo}</p>}
              {!isCorrectAnswer(current, pickedForCurrent) && (
                <div className="row" style={{ marginBottom: 8 }}>
                  <span className="muted">틀린 이유:</span>
                  {WRONG_REASONS.map((r) => {
                    const selected = state.wrongNotes.find((n) => n.questionId === current.id)?.reason === r;
                    return (
                      <button key={r} type="button" className={selected ? "primary" : "ghost"} aria-pressed={selected} onClick={() => update((s) => ({
                        ...s,
                        wrongNotes: s.wrongNotes.map((n) => n.questionId === current.id ? { ...n, reason: r as WrongReason } : n),
                      }))}>{r}</button>
                    );
                  })}
                </div>
              )}
              <div className="row">
                <button className="ghost" onClick={prev}>이전 문제</button>
                <button className="primary" onClick={next}>다음 문제 (Enter)</button>
              </div>
            </div>
          )}
          {pickedForCurrent === null && pool.length > 1 && (
            <div className="row" style={{ marginTop: 8 }}>
              <button className="ghost" onClick={prev}>이전 문제</button>
              <button className="ghost" onClick={next}>건너뛰기</button>
              <span className="muted">키보드 1~5로 보기를 고를 수 있습니다.</span>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {mode === "wrong"
            ? "졸업하지 않은 오답이 없습니다. 문제를 풀어 틀리면 여기에 모입니다."
            : mode === "bookmark"
              ? "다시 볼 문제로 표시한 문제가 없습니다. 문제 화면에서 표시할 수 있습니다."
              : mode === "uncertain"
                ? "애매·찍음으로 맞힌 문제가 없습니다. 확신도를 골라 풀면 여기에 모입니다."
              : "등록된 문제가 없습니다. 기출 등록으로 추가하세요."}
        </div>
      )}

      <details className="today-group">
        <summary>
          <span>과목·단원별 정답률</span>
          <span className="muted">약한 과목·단원 확인</span>
        </summary>
      <h3>과목별 정답률 (연습 포함 · 공식 기출 기준 분리)</h3>
      <div className="card">
        <p className="muted table-scroll-hint">표가 화면보다 넓으면 좌우로 밀어 나머지 열을 볼 수 있습니다.</p>
        <div className="table-scroll quiz-table-scroll" tabIndex={0} role="region" aria-label="과목별 정답률 표">
        <table className="quiz-stats-table">
          <thead>
            <tr><th>과목</th><th>연습 포함 풀이</th><th>연습 포함 정답률</th><th>공식 기출 기준</th><th>상태(연습 포함)</th></tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.subject}>
                <td>{s.subject}</td>
                <td>{s.correct} / {s.total}</td>
                <td>{s.accuracy === null ? "-" : `${s.accuracy}%`}</td>
                <td>{s.officialAccuracy === null ? "미풀이" : `${s.officialCorrect}/${s.officialTotal} · ${s.officialAccuracy}%`}</td>
                <td>
                  {s.failRisk ? (
                    <span className="badge danger">과락 위험 (40점 미만 수준)</span>
                  ) : s.accuracy === null ? (
                    <span className="muted">미풀이</span>
                  ) : (
                    <span className="badge good">안전 구간</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <p className="muted">연습 포함은 연습용 샘플·직접 등록·공식 기출 합산이고, 공식 기출 기준은 공식 기출 풀이만 셉니다. 관련 자격 풀이는 양쪽 모두 제외합니다. 합격 기준 수치는 응시 연도 공고(Q-Net)로 확인이 필요합니다.</p>
      </div>

      <h3>단원별 정답률 (약한 단원 순)</h3>
      <div className="card">
        {(() => {
          const rows = unitStats(state.questions, state.attempts)
            .filter((u) => u.unit !== "(단원 미지정)" || u.total > 0)
            .sort((a, b) => (a.accuracy ?? 101) - (b.accuracy ?? 101));
          return rows.length === 0 ? <p className="muted">문제에 단원을 넣으면 단원별 약점이 표시됩니다.</p> : (
            <>
            <p className="muted table-scroll-hint">표가 화면보다 넓으면 좌우로 밀어 나머지 열을 볼 수 있습니다.</p>
            <div className="table-scroll quiz-table-scroll" tabIndex={0} role="region" aria-label="단원별 정답률 표">
            <table className="quiz-stats-table">
              <thead><tr><th>과목·단원</th><th>등록</th><th>연습 포함 풀이</th><th>연습 포함 정답률</th><th>공식 기출 기준</th></tr></thead>
              <tbody>
                {rows.slice(0, 12).map((u) => (
                  <tr key={`${u.subject}|${u.unit}`}>
                    <td>{u.subject} · {u.unit}</td><td>{u.questions}</td>
                    <td>{u.correct}/{u.total}</td>
                    <td>{u.accuracy === null ? "-" : `${u.accuracy}%`}{u.accuracy !== null && u.accuracy < 40 ? " 과락 위험" : ""}</td>
                    <td>{u.officialAccuracy === null ? "-" : `${u.officialCorrect}/${u.officialTotal} · ${u.officialAccuracy}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            </>
          );
        })()}
      </div>
      </details>
    </section>
  );
}
