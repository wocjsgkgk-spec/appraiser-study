"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ruleBasedGrade } from "@/lib/grading";
import {
  answerVolume,
  ESSAY_TIME_PRESETS,
  formatClock,
  pickEssayMock,
} from "@/lib/training";
import { SUBJECTS_2, type AppState, type EssayQuestion, type GradeResult, type Subject2 } from "@/lib/types";
import { availableEssayYears, essayYearSubjectSet } from "@/lib/batch78";
import GradeView from "./GradeView";
import TimerBar from "./TimerBar";
import { gradeEssayViaApi, uid, type Updater } from "./shared";
import { useTimer } from "./useTimer";
import { draftSavedLabel, parseMockDraft, type MockDraft } from "@/lib/draft";
import { localDateKey } from "@/lib/exam";
import { shouldClearDraft } from "@/lib/batch81";
import { finalGradeTotal } from "@/lib/score";

const MOCK_DRAFT_KEY = "appraiser-study-mock-draft-v1";

interface MockResult {
  essay: EssayQuestion;
  text: string;
  grade: GradeResult;
}

/**
 * 2차 모의고사: 과목별(실무·이론·보상법규) 1문항씩 출제해
 * 제한 시간 안에 답안을 쓰고, 제출하면 문항별 첨삭 채점으로 연결한다.
 */
export default function EssayMock({
  state,
  update,
}: {
  state: AppState;
  update: Updater;
}) {
  const [limitMinutes, setLimitMinutes] = useState(100);
  const [mode, setMode] = useState<"mixed" | "year">("mixed");
  const years = useMemo(() => availableEssayYears(state.essays), [state.essays]);
  const [year, setYear] = useState(0);
  const [subject, setSubject] = useState<Subject2>(SUBJECTS_2[0]);
  const [setInfo, setSetInfo] = useState<{ year: number; subject: Subject2 } | null>(null);
  const effectiveYear = year || years[0] || 0;
  const [autoSubmit, setAutoSubmit] = useState(false);
  const [picked, setPicked] = useState<EssayQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState(0);
  const [grading, setGrading] = useState(false);
  const [results, setResults] = useState<MockResult[] | null>(null);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  // 배치 74: 채점 중 답안 수정 감지용 최신 답안.
  const answersRef = useRef(answers);
  useEffect(() => { answersRef.current = answers; }, [answers]);

  const [savedDraft, setSavedDraft] = useState<MockDraft | null>(() =>
    typeof window === "undefined" ? null : parseMockDraft(localStorage.getItem(MOCK_DRAFT_KEY)),
  );

  const timer = useTimer(limitMinutes * 60, () => {
    if (autoSubmit) void submit();
  });

  // 배치 82: 내가 쓴 초안 시각을 기억해 제출·버리기 때 다른 탭의
  // 더 새로운 초안을 무확인 삭제하지 않는다.
  const ownDraftSavedAtRef = useRef<string | null>(savedDraft?.savedAt ?? null);
  function clearMockDraftGuarded() {
    const stored = parseMockDraft(localStorage.getItem(MOCK_DRAFT_KEY));
    if (stored && !shouldClearDraft(stored.savedAt, ownDraftSavedAtRef.current)) {
      setSavedDraft(stored);
      return;
    }
    localStorage.removeItem(MOCK_DRAFT_KEY);
    setSavedDraft(null);
    ownDraftSavedAtRef.current = null;
  }

  // 작성 중인 모의고사 답안을 임시저장한다.
  useEffect(() => {
    if (!picked) return;
    if (!Object.values(answers).some((v) => v.trim())) return;
    try {
      const savedAt = new Date().toISOString();
      localStorage.setItem(
        MOCK_DRAFT_KEY,
        JSON.stringify({
          essayIds: picked.map((e) => e.id),
          answers,
          limitMinutes,
          savedAt,
          ...(setInfo ? { year: setInfo.year, subject: setInfo.subject } : {}),
        }),
      );
      ownDraftSavedAtRef.current = savedAt;
    } catch { /* 저장 실패 시에도 작성은 계속 */ }
  }, [picked, answers, limitMinutes, setInfo]);

  function resumeDraft() {
    if (!savedDraft) return;
    const questions = savedDraft.essayIds
      .map((id) => state.essays.find((e) => e.id === id))
      .filter((e): e is EssayQuestion => !!e);
    if (questions.length === 0) {
      localStorage.removeItem(MOCK_DRAFT_KEY);
      setSavedDraft(null);
      return;
    }
    setLimitMinutes(savedDraft.limitMinutes);
    setSetInfo(savedDraft.year && savedDraft.subject && SUBJECTS_2.includes(savedDraft.subject as Subject2)
      ? { year: savedDraft.year, subject: savedDraft.subject as Subject2 } : null);
    setPicked(questions);
    setAnswers(savedDraft.answers);
    setCurrent(0);
    setResults(null);
    setError("임시저장된 답안을 불러왔습니다. 타이머는 처음부터 다시 시작합니다.");
    timer.reset();
    timer.start();
  }

  function start() {
    // 배치 74: 새로 시작 전 키를 다시 읽어 다른 탭이 쓴 초안까지
    // 확인 대상에 넣는다(낡은 savedDraft로 확인 없이 지우지 않기).
    const freshDraft = parseMockDraft(localStorage.getItem(MOCK_DRAFT_KEY));
    if (freshDraft) setSavedDraft(freshDraft);
    // 이어풀기 초안이 있으면 확인 없이 지우지 않는다(배치 31).
    if (freshDraft && !window.confirm("임시저장된 모의고사 답안이 있습니다. 새로 시작하면 그 답안은 지워집니다. 계속할까요?")) return;
    const set = mode === "year" && effectiveYear
      ? essayYearSubjectSet(state.essays, effectiveYear, subject) : null;
    const questions = set ? set.essays : pickEssayMock(state.essays, Date.now() % 100000);
    if (questions.length === 0) { setError("선택한 연도·과목의 공식 기출이 없습니다. 공개 자료 팩을 적용했는지 확인하세요."); return; }
    setSetInfo(set ? { year: set.year, subject: set.subject } : null);
    setPicked(questions);
    setAnswers({});
    setCurrent(0);
    setResults(null);
    setError("");
    localStorage.removeItem(MOCK_DRAFT_KEY);
    setSavedDraft(null);
    timer.reset();
    timer.start();
  }

  async function submit() {
    if (!picked || submitting.current) return;
    submitting.current = true;
    setGrading(true);
    setError("");
    const seconds = timer.elapsedNow();
    timer.pause();
    const submittedAnswers = { ...answers };
    try {
      const graded: MockResult[] = [];
      const usages: { provider: string; tokensIn: number; tokensOut: number }[] = [];
      for (const essay of picked) {
        const text = (answers[essay.id] ?? "").trim();
        if (!text) {
          graded.push({ essay, text: "", grade: ruleBasedGrade(essay, "") });
          continue;
        }
        const res = await gradeEssayViaApi(essay, text);
        graded.push({ essay, text, grade: res.grade });
        if (res.usage) usages.push(res.usage);
      }
      const at = new Date().toISOString();
      update((s) => ({
        ...s,
        answers: [
          ...s.answers,
          ...graded.filter((g) => g.text).map((g) => ({
            id: uid(),
            essayId: g.essay.id,
            text: g.text,
            createdAt: at,
            grade: g.grade,
            seconds,
            limitSeconds: limitMinutes * 60,
            mode: "mock" as const,
          })),
        ],
        usage: [
          ...s.usage,
          ...usages.map((u) => ({ id: uid(), at, ...u })),
        ],
        essayMocks: [
          ...(s.essayMocks ?? []),
          {
            id: uid(),
            at,
            essayIds: picked.map((e) => e.id),
            seconds,
            limitSeconds: limitMinutes * 60,
            totalScore: Math.round(graded.reduce((sum, g) => sum + finalGradeTotal(g.grade), 0) * 10) / 10,
            maxScore: graded.reduce((sum, g) => sum + g.grade.maxTotal, 0),
            ...(setInfo ? { year: setInfo.year, subject: setInfo.subject } : {}),
          },
        ],
      }));
      // 배치 74: 채점 중 답안을 고쳤으면 초안을 지우지 않는다.
      // 고친 답안은 초안 effect가 이미 저장했으니 이어풀기로 남긴다.
      const editedDuringGrading = picked.some(
        (e) => (answersRef.current[e.id] ?? "") !== (submittedAnswers[e.id] ?? ""),
      );
      if (editedDuringGrading) {
        setSavedDraft(parseMockDraft(localStorage.getItem(MOCK_DRAFT_KEY)));
        setError("채점 중 수정한 답안은 임시저장 초안으로 남겼습니다. 채점 결과는 제출 시점 답안 기준입니다.");
      } else {
        clearMockDraftGuarded();
      }
      setResults(graded);
      setPicked(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "채점에 실패했습니다.");
    } finally {
      setGrading(false);
      submitting.current = false;
    }
  }

  const totalChars = picked
    ? picked.reduce(
        (sum, e) => sum + (answers[e.id] ?? "").replace(/\s/g, "").length,
        0,
      )
    : 0;
  const essay = picked?.[current];
  const volume = essay
    ? answerVolume(
        answers[essay.id] ?? "",
        essay.rubric.reduce((sum, r) => sum + r.maxScore, 0),
        timer.elapsed,
      )
    : null;

  return (
    <div className="card">
      <h3>2차 모의고사 (혼합 3문항 또는 연도×과목 4문항 실전 세트)</h3>
      {!picked && !results && savedDraft && (
        <div className="banner" role="status">
          제출하지 않은 모의고사 답안이 임시저장돼 있습니다
          {savedDraft.savedAt && ` (${draftSavedLabel(savedDraft.savedAt)} 저장)`}.{" "}
          <button className="primary" onClick={resumeDraft}>이어서 쓰기</button>{" "}
          <button
            className="ghost"
            onClick={() => {
              if (!window.confirm("임시저장된 모의고사 답안을 버릴까요?")) return;
              // 확인 뒤 다른 탭이 쓴 초안은 지우지 않는다.
              const fresh = parseMockDraft(localStorage.getItem(MOCK_DRAFT_KEY));
              if (fresh && savedDraft && fresh.savedAt !== savedDraft.savedAt) { setSavedDraft(fresh); return; }
              localStorage.removeItem(MOCK_DRAFT_KEY);
              setSavedDraft(null);
            }}
          >
            버리기
          </button>
        </div>
      )}
      {!picked && !results && (
        <>
          <p className="muted">
            혼합은 과목별 1문항씩 3문항, 연도×과목 실전 세트는 공식 기출
            한 과목 4문항(합계 100점)을 출제합니다. 컴퓨터 작성 모의이며,
            자필 답안은 각 문항의 자필 업로드에서 따로 첨삭하세요.
          </p>
          <div className="row">
            <select style={{ maxWidth: 180, flex: "1 1 150px" }} value={mode} aria-label="모의고사 방식"
              onChange={(e) => { const m = e.target.value as "mixed" | "year"; setMode(m); if (m === "year") setLimitMinutes(120); }}>
              <option value="mixed">과목 혼합 3문항</option>
              <option value="year">연도×과목 실전 4문항</option>
            </select>
            {mode === "year" && (<>
              <select style={{ maxWidth: 140, flex: "1 1 110px" }} value={effectiveYear} aria-label="연도"
                onChange={(e) => setYear(Number(e.target.value))}>
                {years.map((y) => <option key={y} value={y}>{y}년</option>)}
              </select>
              <select style={{ maxWidth: 220, flex: "1 1 170px" }} value={subject} aria-label="과목"
                onChange={(e) => setSubject(e.target.value as Subject2)}>
                {SUBJECTS_2.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </>)}
            <select
              style={{ maxWidth: 180, flex: "1 1 150px" }}
              value={limitMinutes}
              onChange={(e) => setLimitMinutes(Number(e.target.value))}
              aria-label="제한 시간"
            >
              {!ESSAY_TIME_PRESETS.some((p) => p.minutes === 120) && <option value={120}>120분 (실전)</option>}
              {ESSAY_TIME_PRESETS.map((p) => (
                <option key={p.minutes} value={p.minutes}>
                  {p.label}
                </option>
              ))}
            </select>
            <label className="check-label">
              <input
                type="checkbox"
                checked={autoSubmit}
                onChange={(e) => setAutoSubmit(e.target.checked)}
              />{" "}
              <span>시간 종료 시 자동 제출</span>
            </label>
            <button
              className="primary"
              onClick={start}
              disabled={state.essays.length === 0}
            >
              모의고사 시작
            </button>
          </div>
          {(state.essayMocks ?? []).length > 0 && (
            <table>
              <thead>
                <tr>
                  <th scope="col">일시</th>
                  <th scope="col">세트</th>
                  <th scope="col">점수</th>
                  <th scope="col">소요 / 제한</th>
                </tr>
              </thead>
              <tbody>
                {[...(state.essayMocks ?? [])]
                  .reverse()
                  .slice(0, 5)
                  .map((m) => (
                    <tr key={m.id}>
                      <td>{localDateKey(m.at)}</td>
                      <td>{m.year ? `${m.year}년 ${m.subject ?? ""}` : "혼합"}</td>
                      <td>
                        {m.totalScore} / {m.maxScore}점
                      </td>
                      <td>
                        {formatClock(m.seconds)} / {formatClock(m.limitSeconds)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {picked && essay && volume && (
        <>
          <TimerBar
            state={timer.state}
            running={timer.running}
            onStart={timer.start}
            onPause={timer.pause}
            onReset={timer.reset}
          />
          <div className="row" style={{ marginTop: 10 }}>
            {picked.map((e, i) => (
              <button
                key={e.id}
                className={i === current ? "primary" : "ghost"}
                onClick={() => setCurrent(i)}
              >
                {i + 1}. {e.subject}
                {(answers[e.id] ?? "").trim() ? " ✓" : ""}
              </button>
            ))}
          </div>
          <p style={{ fontSize: 16 }}>
            <span className="badge">{essay.subject}</span> {essay.prompt}
          </p>
          <textarea
            rows={14}
            maxLength={100000}
            value={answers[essay.id] ?? ""}
            onChange={(e) =>
              setAnswers((a) => ({ ...a, [essay.id]: e.target.value }))
            }
            placeholder="Ⅰ. 서론&#10;..."
            aria-label="모의고사 답안"
          />
          <p className="muted">
            이 문항 공백 제외 {volume.charsNoSpace}자 (권장 약 {volume.targetChars}
            자, {Math.round(volume.targetRatio * 100)}%) · 문단 {volume.paragraphs}개
            {volume.charsPerMinute !== null &&
              ` · 분당 약 ${volume.charsPerMinute}자`}{" "}
            · 전체 답안 {totalChars}자
          </p>
          {error && <div className="banner">{error}</div>}
          <div className="row">
            <button
              className="primary"
              onClick={() => void submit()}
              disabled={grading}
            >
              {grading ? "채점 중..." : "제출하고 첨삭 채점 받기"}
            </button>
            <button
              className="ghost"
              onClick={() => {
                if (
                  Object.values(answers).some((v) => v.trim()) &&
                  !window.confirm("모의고사를 중단할까요? 답안은 임시저장돼 이어서 쓸 수 있습니다.")
                )
                  return;
                timer.pause();
                setPicked(null);
                setSavedDraft(parseMockDraft(localStorage.getItem(MOCK_DRAFT_KEY)));
              }}
              disabled={grading}
            >
              중단
            </button>
          </div>
        </>
      )}

      {results && (
        <>
          {error && <div className="banner" role="status">{error}</div>}
          <p>
            <strong>
              모의고사 결과{" "}
              {Math.round(results.reduce((sum, r) => sum + finalGradeTotal(r.grade), 0) * 10) / 10} /{" "}
              {results.reduce((sum, r) => sum + r.grade.maxTotal, 0)}점
            </strong>{" "}
            <span className="muted">
              (문항별 첨삭은 아래와 각 문항 기록에 저장됐습니다)
            </span>
          </p>
          {results.map((r) => (
            <div key={r.essay.id}>
              <h3>
                [{r.essay.subject}] {r.essay.title}
                {!r.text && <span className="badge danger">미작성</span>}
              </h3>
              <GradeView text={r.text || "(미작성)"} grade={r.grade} />
            </div>
          ))}
          <button className="ghost" onClick={() => setResults(null)}>
            닫기
          </button>
        </>
      )}
    </div>
  );
}
