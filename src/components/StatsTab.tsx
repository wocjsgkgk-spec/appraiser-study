"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { todayKey } from "@/lib/cards";
import { CALC_KIND_LABEL, type CalcKind } from "@/lib/calc";
import { formatClock } from "@/lib/training";
import { activityHeatmap, essayAverageRate, last7DaysActivity, pickMockQuestions, scoreMock, studyStreak, trendSeries, wrongReasonStats } from "@/lib/exam";
import TrendChart from "./TrendChart";
import { axisRates, weakRubrics } from "@/lib/analysis";
import { celebrate } from "@/lib/celebrate";
import { englishStatus, weeklyBalance } from "@/lib/planner";
import { readiness } from "@/lib/readiness";
import { applyAttemptToWrongNotes, subjectStats } from "@/lib/quiz";
import type { AppState, Question } from "@/lib/types";
import { uid, type Updater } from "./shared";

export default function StatsTab({ state, update }: { state: AppState; update: Updater }) {
  const stats = subjectStats(state.attempts);
  const activity = last7DaysActivity(state, todayKey());
  const reasons = wrongReasonStats(state.wrongNotes);
  const streak = studyStreak(state, todayKey());
  const heatmap = activityHeatmap(state, todayKey(), 12);
  const heatColors = ["var(--bg-subtle)", "#bfe3d2", "#7fc7a5", "#3d9a71", "#1f6b4a"];
  const maxActivity = Math.max(1, ...activity.map((d) => d.attempts));

  const [exam, setExam] = useState<Question[] | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [seconds, setSeconds] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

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

  function startExam() {
    const picked = pickMockQuestions(state.questions, 20, Date.now() % 100000);
    if (picked.length === 0) return;
    setExam(picked);
    setAnswers({});
    setSeconds(0);
    startedAt.current = Date.now();
    if (timer.current) clearInterval(timer.current);
    // 숨긴 탭에서 interval이 늦어져도 실제 경과 시간을 쓴다.
    timer.current = setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt.current) / 1000)),
      500,
    );
  }

  function submitExam() {
    if (!exam) return;
    if (timer.current) clearInterval(timer.current);
    const at = new Date().toISOString();
    const elapsed = Math.max(seconds, Math.floor((Date.now() - startedAt.current) / 1000));
    const record = scoreMock(exam, answers, elapsed, at, uid());
    update((s) => {
      let notes = s.wrongNotes;
      const attempts = exam.map((q) => {
        const correct = answers[q.id] === q.answerIndex;
        notes = applyAttemptToWrongNotes(notes, q.id, correct, at);
        return { id: uid(), questionId: q.id, subject: q.subject, selected: answers[q.id] ?? -1, correct, at };
      });
      return { ...s, attempts: [...s.attempts, ...attempts], wrongNotes: notes, mockExams: [...(s.mockExams ?? []), record] };
    });
    setExam(null);
    void celebrate();
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <section className="tab-section">
      <h2>성적 분석·모의고사</h2>

      {(() => {
        const r = readiness(state);
        return (
          <div className="card">
            <h3>1차·2차 균형 준비도 {r.score === null ? "" : `${r.score}점`}</h3>
            <div className="progress" style={{ height: 10 }} role="progressbar" aria-valuenow={r.score ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="균형 준비도">
              <div className="progress-fill" style={{ width: `${r.score ?? 0}%`, background: "var(--good)" }} />
            </div>
            <p>1차 {r.firstScore === null ? "기록 없음" : `${r.firstScore}점`} · 2차 {r.secondScore === null ? "기록 없음" : `${r.secondScore}점`}{r.weakestSubject ? ` · 가장 약한 과목 ${r.weakestSubject}` : ""}</p>
            <p className="muted">{r.recommendation}</p>
            <p className="muted">{r.sampleNote}</p>
          </div>
        );
      })()}

      {(() => {
        const balance = weeklyBalance(state, todayKey());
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
            <p className="muted">{englishStatus(state, todayKey())}</p>
            <div className="row">
              <label>시험 <input style={{ width: 120 }} placeholder="TOEIC 등" value={state.englishScore?.test ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, test: e.target.value || undefined } }))} /></label>
              <label>점수 <input type="number" style={{ width: 90 }} value={state.englishScore?.score ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, score: Number(e.target.value) || undefined } }))} /></label>
              <label>기준 점수 <input type="number" style={{ width: 90 }} value={state.englishScore?.target ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, target: Number(e.target.value) || undefined } }))} /></label>
              <label>유효기간 <input type="date" style={{ width: "auto" }} value={state.englishScore?.expiresAt ?? ""} onChange={(e) => update((s) => ({ ...s, englishScore: { ...s.englishScore, expiresAt: e.target.value || undefined } }))} /></label>
            </div>
          </div>
        );
      })()}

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
            <div className="progress" style={{ height: 8 }}>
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
      </div>

      <div className="card">
        <h3>2차 약점 분석</h3>
        {(() => { const weak = weakRubrics(state.answers); const ax = axisRates(state.answers);
          return weak.length === 0 ? <p className="muted">채점 기록이 쌓이면 항목별 약점이 표시됩니다.</p> : (<>
            <p className="muted">법령 근거 {ax.law ?? "-"}% · AI 판단 {ax.ai ?? "-"}% (누적 득점률)</p>
            <ul>{weak.map((w) => <li key={w.axis+w.name}>{w.name} — {w.rate}% ({w.count}회 채점)</li>)}</ul>
          </>); })()}
      </div>
      <div className="card">
        <h3>최근 28일 추세</h3>
        <TrendChart points={trendSeries(state, todayKey(), 28)} />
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

      <div className="card">
        <h3>1차 모의고사 (최대 20문항, 과목 균형)</h3>
        {!exam ? (
          <>
            <p className="muted">등록 문제 {state.questions.length}개에서 출제합니다. 제출하면 오답 노트와 성적에 반영됩니다.</p>
            <button className="primary" onClick={startExam} disabled={state.questions.length === 0}>모의고사 시작</button>
            {(state.mockExams ?? []).length > 0 && (
              <table>
                <thead><tr><th>일시</th><th>점수</th><th>소요</th></tr></thead>
                <tbody>
                  {[...(state.mockExams ?? [])].reverse().slice(0, 5).map((m) => (
                    <tr key={m.id}>
                      <td>{m.at.slice(0, 10)}</td>
                      <td>{m.correct}/{m.total}</td>
                      <td>{Math.floor(m.seconds / 60)}분 {m.seconds % 60}초</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        ) : (
          <>
            <p><strong>경과 {mm}:{ss}</strong> · 답한 문항 {Object.keys(answers).length}/{exam.length}</p>
            {exam.map((q, i) => (
              <div key={q.id} style={{ marginBottom: 16 }}>
                <p><span className="badge">{q.subject}</span> {i + 1}. {q.stem}</p>
                {q.choices.map((c, ci) => (
                  <label key={ci} style={{ display: "block" }}>
                    <input
                      type="radio"
                      style={{ width: "auto" }}
                      name={q.id}
                      checked={answers[q.id] === ci}
                      onChange={() => setAnswers((a) => ({ ...a, [q.id]: ci }))}
                    /> {ci + 1}. {c}
                  </label>
                ))}
              </div>
            ))}
            <button className="primary" onClick={submitExam}>제출하고 채점</button>{" "}
            <button className="ghost" onClick={() => {
              if (Object.keys(answers).length > 0 && !window.confirm("모의고사를 취소할까요? 답한 내용은 기록되지 않습니다.")) return;
              if (timer.current) clearInterval(timer.current);
              setExam(null);
            }}>취소</button>
          </>
        )}
      </div>
    </section>
  );
}
