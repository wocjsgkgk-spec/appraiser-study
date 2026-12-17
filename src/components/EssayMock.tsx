"use client";

import { useRef, useState } from "react";
import { ruleBasedGrade } from "@/lib/grading";
import {
  answerVolume,
  ESSAY_TIME_PRESETS,
  formatClock,
  pickEssayMock,
} from "@/lib/training";
import type { AppState, EssayQuestion, GradeResult } from "@/lib/types";
import GradeView from "./GradeView";
import TimerBar from "./TimerBar";
import { gradeEssayViaApi, uid, type Updater } from "./shared";
import { useTimer } from "./useTimer";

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
  const [autoSubmit, setAutoSubmit] = useState(false);
  const [picked, setPicked] = useState<EssayQuestion[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [current, setCurrent] = useState(0);
  const [grading, setGrading] = useState(false);
  const [results, setResults] = useState<MockResult[] | null>(null);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  const timer = useTimer(limitMinutes * 60, () => {
    if (autoSubmit) void submit();
  });

  function start() {
    const questions = pickEssayMock(state.essays, Date.now() % 100000);
    if (questions.length === 0) return;
    setPicked(questions);
    setAnswers({});
    setCurrent(0);
    setResults(null);
    setError("");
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
          ...graded.map((g) => ({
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
            totalScore: graded.reduce((sum, g) => sum + g.grade.total, 0),
            maxScore: graded.reduce((sum, g) => sum + g.grade.maxTotal, 0),
          },
        ],
      }));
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
      <h3>2차 모의고사 (과목별 1문항 · 시간 제한 · 제출 후 첨삭 채점)</h3>
      {!picked && !results && (
        <>
          <p className="muted">
            등록된 논술 {state.essays.length}문항에서 감정평가실무·감정평가이론·
            감정평가 및 보상법규 과목별로 1문항씩 출제합니다. 제출하면 문항별
            첨삭 채점 결과와 소요 시간이 기록됩니다.
          </p>
          <div className="row">
            <select
              style={{ maxWidth: 220 }}
              value={limitMinutes}
              onChange={(e) => setLimitMinutes(Number(e.target.value))}
              aria-label="제한 시간"
            >
              {ESSAY_TIME_PRESETS.map((p) => (
                <option key={p.minutes} value={p.minutes}>
                  {p.label}
                </option>
              ))}
            </select>
            <label style={{ margin: 0 }}>
              <input
                type="checkbox"
                style={{ width: "auto" }}
                checked={autoSubmit}
                onChange={(e) => setAutoSubmit(e.target.checked)}
              />{" "}
              시간 종료 시 자동 제출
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
                  <th>일시</th>
                  <th>점수</th>
                  <th>소요 / 제한</th>
                </tr>
              </thead>
              <tbody>
                {[...(state.essayMocks ?? [])]
                  .reverse()
                  .slice(0, 5)
                  .map((m) => (
                    <tr key={m.id}>
                      <td>{m.at.slice(0, 10)}</td>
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
                timer.pause();
                setPicked(null);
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
          <p>
            <strong>
              모의고사 결과{" "}
              {results.reduce((sum, r) => sum + r.grade.total, 0)} /{" "}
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
