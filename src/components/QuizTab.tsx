"use client";

import { useMemo, useState } from "react";
import {
  activeWrongQuestions,
  applyAttemptToWrongNotes,
  subjectStats,
} from "@/lib/quiz";
import { SUBJECTS_1, WRONG_REASONS, type AppState, type Question, type Subject1, type WrongReason } from "@/lib/types";
import { uid, type Updater } from "./shared";
import Markdown from "./Markdown";

type Mode = "all" | "wrong" | "bookmark" | Subject1;

export default function QuizTab({
  state,
  update,
}: {
  state: AppState;
  update: Updater;
}) {
  const [mode, setMode] = useState<Mode>("all");
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [pickedQuestionId, setPickedQuestionId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    subject: "민법" as Subject1,
    stem: "",
    choices: ["", "", "", "", ""],
    answerIndex: 0,
    explanation: "",
  });

  const wrongQs = useMemo(
    () => activeWrongQuestions(state.questions, state.wrongNotes),
    [state.questions, state.wrongNotes],
  );
  const bookmarkQs = state.questions.filter((q) => q.bookmarked);
  const pool: Question[] =
    mode === "all"
      ? state.questions
      : mode === "wrong"
        ? wrongQs
        : mode === "bookmark"
          ? bookmarkQs
          : state.questions.filter((q) => q.subject === mode);
  const current = pool[Math.min(index, Math.max(0, pool.length - 1))];
  // 오답 졸업 등으로 현재 문제가 바뀌면 이전 선택 표시가 새 문제에 남지 않게 한다.
  const pickedForCurrent = picked !== null && pickedQuestionId === current?.id ? picked : null;
  const stats = subjectStats(state.attempts);

  function pick(choice: number) {
    if (!current || pickedForCurrent !== null) return;
    setPicked(choice);
    setPickedQuestionId(current.id);
    const correct = choice === current.answerIndex;
    const at = new Date().toISOString();
    update((s) => ({
      ...s,
      attempts: [
        ...s.attempts,
        { id: uid(), questionId: current.id, subject: current.subject, selected: choice, correct, at },
      ],
      wrongNotes: applyAttemptToWrongNotes(s.wrongNotes, current.id, correct, at),
    }));
  }

  function next() {
    setPicked(null);
    setPickedQuestionId(null);
    setIndex((i) => (pool.length === 0 ? 0 : (i + 1) % pool.length));
  }

  function addQuestion() {
    if (!form.stem.trim() || form.choices.some((c) => !c.trim())) return;
    update((s) => ({
      ...s,
      questions: [
        ...s.questions,
        {
          id: uid(),
          subject: form.subject,
          stem: form.stem.trim(),
          choices: form.choices.map((c) => c.trim()),
          answerIndex: form.answerIndex,
          explanation: form.explanation.trim(),
          source: "user",
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setForm({ ...form, stem: "", choices: ["", "", "", "", ""], explanation: "" });
    setShowForm(false);
  }

  return (
    <section className="tab-section">
      <h2>1차 객관식</h2>
      <div className="row segmented" role="group" aria-label="문제 풀기 모드">
        <button className="ghost" aria-pressed={mode === "all"} onClick={() => { setMode("all"); setIndex(0); setPicked(null); }}>
          전체 ({state.questions.length})
        </button>
        <button className="ghost" aria-pressed={mode === "wrong"} onClick={() => { setMode("wrong"); setIndex(0); setPicked(null); }}>
          오답만 다시 풀기 ({wrongQs.length})
        </button>
        <button className="ghost" aria-pressed={mode === "bookmark"} onClick={() => { setMode("bookmark"); setIndex(0); setPicked(null); }}>
          다시 볼 문제 ({bookmarkQs.length})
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

      {showForm && (
        <div className="card">
          <h3>문제 등록 (본인이 입력한 자료만 사용)</h3>
          <label>과목</label>
          <select
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value as Subject1 })}
          >
            {SUBJECTS_1.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <label>지문</label>
          <textarea rows={3} value={form.stem} onChange={(e) => setForm({ ...form, stem: e.target.value })} />
          {form.choices.map((c, i) => (
            <div key={i}>
              <label>보기 {i + 1}</label>
              <input
                value={c}
                onChange={(e) => {
                  const choices = [...form.choices];
                  choices[i] = e.target.value;
                  setForm({ ...form, choices });
                }}
              />
            </div>
          ))}
          <label>정답</label>
          <select
            value={form.answerIndex}
            onChange={(e) => setForm({ ...form, answerIndex: Number(e.target.value) })}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n - 1}>{n}번</option>
            ))}
          </select>
          <label>해설</label>
          <textarea rows={2} value={form.explanation} onChange={(e) => setForm({ ...form, explanation: e.target.value })} />
          <p><button className="primary" onClick={addQuestion}>등록</button></p>
        </div>
      )}

      {current ? (
        <div className="card">
          <div className="row">
            <span className="badge">{current.subject}</span>
            {current.source === "sample" && <span className="badge">연습용 샘플(직접 작성)</span>}
            <span className="muted">{Math.min(index + 1, pool.length)} / {pool.length}</span>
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
            <button
              className="ghost"
              onClick={() => {
                if (!window.confirm("이 문제를 삭제할까요? 풀이 기록은 성적에 남습니다.")) return;
                update((s) => ({
                  ...s,
                  questions: s.questions.filter((q) => q.id !== current.id),
                  wrongNotes: s.wrongNotes.filter((n) => n.questionId !== current.id),
                }));
                setPicked(null);
                setPickedQuestionId(null);
                setIndex(0);
              }}
            >
              문제 삭제
            </button>
          </div>
          <p className="question-stem">{current.stem}</p>
          {current.choices.map((c, i) => (
            <button
              key={i}
              className={
                "choice" +
                (pickedForCurrent !== null && i === current.answerIndex
                  ? " correct"
                  : pickedForCurrent === i
                    ? " wrong"
                    : "")
              }
              onClick={() => pick(i)}
            >
              {i + 1}. {c}
            </button>
          ))}
          {pickedForCurrent !== null && (
            <div>
              <p>
                {pickedForCurrent === current.answerIndex ? (
                  <span className="badge good">정답</span>
                ) : (
                  <span className="badge danger">오답 — 오답 노트에 자동 수집됨</span>
                )}
              </p>
              {current.explanation && <div className="muted">해설:<Markdown text={current.explanation} /></div>}
              {pickedForCurrent !== current.answerIndex && (
                <div className="row" style={{ marginBottom: 8 }}>
                  <span className="muted">틀린 이유:</span>
                  {WRONG_REASONS.map((r) => (
                    <button key={r} className="ghost" onClick={() => update((s) => ({
                      ...s,
                      wrongNotes: s.wrongNotes.map((n) => n.questionId === current.id ? { ...n, reason: r as WrongReason } : n),
                    }))}>{r}</button>
                  ))}
                </div>
              )}
              <button className="primary" onClick={next}>다음 문제</button>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          {mode === "wrong"
            ? "졸업하지 않은 오답이 없습니다. 문제를 풀어 틀리면 여기에 모입니다."
            : mode === "bookmark"
              ? "다시 볼 문제로 표시한 문제가 없습니다. 문제 화면에서 표시할 수 있습니다."
              : "등록된 문제가 없습니다. 기출 등록으로 추가하세요."}
        </div>
      )}

      <h3>과목별 정답률</h3>
      <div className="card">
        <table>
          <thead>
            <tr><th>과목</th><th>풀이</th><th>정답률</th><th>상태</th></tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.subject}>
                <td>{s.subject}</td>
                <td>{s.correct} / {s.total}</td>
                <td>{s.accuracy === null ? "-" : `${s.accuracy}%`}</td>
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
        <p className="muted">합격 기준 수치는 응시 연도 공고(Q-Net)로 확인이 필요합니다.</p>
      </div>
    </section>
  );
}
