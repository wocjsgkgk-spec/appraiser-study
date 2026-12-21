"use client";

// KaTeX CSS는 계산 탭에서만 필요하다(배치 27: 전역 로딩 제거).
import "katex/dist/katex.min.css";

import { useMemo, useRef, useState } from "react";
import { todayKey } from "@/lib/cards";
import {
  CALC_KIND_LABEL,
  generateCalcProblem,
  gradeCalc,
  type CalcGrade,
  type CalcKind,
  type CalcProblem,
} from "@/lib/calc";
import type { AppState } from "@/lib/types";
import { uid, type Updater } from "./shared";
import { renderFormula } from "@/lib/formula";

const KIND_OPTIONS: { id: CalcKind | "random"; label: string }[] = [
  { id: "random", label: "무작위" },
  ...(Object.entries(CALC_KIND_LABEL) as [CalcKind, string][]).map(
    ([id, label]) => ({ id, label }),
  ),
];

/**
 * 계산 연습: 감정평가 계산 문제를 생성해 단계별로 풀고,
 * 틀린 단계를 표시해 어디서 계산이 어긋났는지 확인한다.
 */
export default function CalcTab({
  state,
  update,
}: {
  state: AppState;
  update: Updater;
}) {
  const [kind, setKind] = useState<CalcKind | "random">("random");
  const [problem, setProblem] = useState<CalcProblem>(() =>
    generateCalcProblem("random", 20261217),
  );
  const [inputs, setInputs] = useState<string[]>([]);
  const [grade, setGrade] = useState<CalcGrade | null>(null);
  const [message, setMessage] = useState("");
  const recordedRef = useRef("");
  const cardMadeRef = useRef("");

  const summary = useMemo(() => {
    const attempts = state.calcAttempts ?? [];
    if (attempts.length === 0) return null;
    const correct = attempts.reduce((s, a) => s + a.correctSteps, 0);
    const total = attempts.reduce((s, a) => s + a.totalSteps, 0);
    return {
      count: attempts.length,
      rate: total === 0 ? 0 : Math.round((correct / total) * 100),
    };
  }, [state.calcAttempts]);

  function newProblem(nextKind: CalcKind | "random" = kind) {
    setProblem(generateCalcProblem(nextKind, Date.now() % 100000000));
    setInputs([]);
    setGrade(null);
    setMessage("");
  }

  function check() {
    const result = gradeCalc(problem, inputs);
    setGrade(result);
    // 같은 문제·같은 답으로 다시 눌러도 기록이 중복되지 않게 한다.
    const signature = `${problem.id}|${inputs.join("|")}`;
    if (recordedRef.current === signature) return;
    recordedRef.current = signature;
    update((s) => ({
      ...s,
      calcAttempts: [
        ...(s.calcAttempts ?? []),
        {
          id: uid(),
          at: new Date().toISOString(),
          kind: problem.kind,
          correctSteps: result.correct,
          totalSteps: result.total,
          firstWrongStep: result.firstWrong,
        },
      ],
    }));
  }

  function wrongStepsToCard() {
    if (!grade || grade.firstWrong < 0) return;
    if (cardMadeRef.current === problem.id) {
      setMessage("이미 이 문제의 틀린 단계 카드를 만들었습니다.");
      return;
    }
    cardMadeRef.current = problem.id;
    const wrong = problem.steps.filter((_, i) => !grade.results[i]);
    update((s) => ({
      ...s,
      cards: [
        ...s.cards,
        {
          id: uid(),
          front: `[계산] ${CALC_KIND_LABEL[problem.kind]} — ${wrong
            .map((w) => w.label)
            .join(", ")} 산식은?`,
          back:
            wrong
              .map(
                (w) =>
                  `${w.label} = ${w.formula} = ${w.expected.toLocaleString("ko-KR")}${w.unit}`,
              )
              .join("\n") + `\n\n${problem.note}`,
          kind: "계산 공식",
          intervalDays: 1,
          dueDate: todayKey(),
          reviews: 0,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setMessage("틀린 단계 산식을 암기 카드로 만들었습니다.");
  }

  return (
    <section className="tab-section">
      <h2>계산 연습 (2차 실무)</h2>
      <p className="muted">
        거래사례비교법·공시지가기준법·수익환원법·원가법 문제를 생성해 단계별로
        채점합니다. 수치는 직접 만든 연습용이며, 허용 오차는 단계별 1%입니다.
        {summary &&
          ` 지금까지 ${summary.count}문제, 단계 정답률 ${summary.rate}%.`}
      </p>

      <div className="card">
        <div className="row">
          <select
            style={{ maxWidth: 300 }}
            value={kind}
            onChange={(e) => {
              const next = e.target.value as CalcKind | "random";
              setKind(next);
              newProblem(next);
            }}
            aria-label="계산 유형"
          >
            {KIND_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <button className="ghost" onClick={() => newProblem()}>
            새 문제
          </button>
        </div>

        <h3>
          <span className="badge">{CALC_KIND_LABEL[problem.kind]}</span>{" "}
          {problem.title}
        </h3>
        <table>
          <tbody>
            {problem.givens.map((g) => (
              <tr key={g.label}>
                <td style={{ width: "45%" }}>{g.label}</td>
                <td>
                  <strong>{g.value}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h3>단계별 풀이</h3>
        {problem.steps.map((step, i) => {
          const result = grade?.results[i];
          const isFirstWrong = grade?.firstWrong === i;
          return (
            <div
              key={step.label}
              className="card"
              style={
                grade
                  ? {
                      borderColor: result ? "#1e7a34" : "#b3261e",
                      background: result ? "#eaf6ec" : "#fdecea",
                    }
                  : undefined
              }
            >
              <label style={{ marginTop: 0 }}>
                {i + 1}단계. {step.label} ({step.unit})
                {grade &&
                  (result ? (
                    <span className="badge good">정답</span>
                  ) : (
                    <span className="badge danger">
                      {isFirstWrong ? "여기서 처음 틀렸습니다" : "틀림"}
                    </span>
                  ))}
              </label>
              <input
                inputMode="decimal"
                placeholder={`숫자 입력 (${step.unit})`}
                value={inputs[i] ?? ""}
                onChange={(e) => {
                  const next = [...inputs];
                  next[i] = e.target.value;
                  setInputs(next);
                }}
                aria-label={`${step.label} 답`}
              />
              {grade && (
                <p className="muted" style={{ marginBottom: 0 }}>
                  산식:{" "}
                  {renderFormula(step.formula) ? (
                    <span dangerouslySetInnerHTML={{ __html: renderFormula(step.formula) }} />
                  ) : (
                    step.formula
                  )}{" = "}
                  <strong>
                    {step.expected.toLocaleString("ko-KR")}
                    {step.unit}
                  </strong>
                  {!result &&
                    grade.parsed[i] !== null &&
                    ` · 내 답 ${grade.parsed[i]!.toLocaleString("ko-KR")}${step.unit}`}
                  {!result && grade.parsed[i] === null && " · 미입력"}
                </p>
              )}
            </div>
          );
        })}

        {grade && (
          <div className="banner" role="status">
            {grade.correct} / {grade.total}단계 정답
            {grade.firstWrong >= 0
              ? ` — ${grade.firstWrong + 1}단계(${problem.steps[grade.firstWrong].label})부터 다시 확인하세요. 앞 단계가 틀리면 뒤 단계도 연쇄로 틀릴 수 있습니다.`
              : " — 전부 맞혔습니다."}
            <div className="muted">{problem.note}</div>
          </div>
        )}
        {message && <div className="banner">{message}</div>}
        <div className="row">
          <button className="primary" onClick={check}>
            단계 채점
          </button>
          <button className="ghost" onClick={() => newProblem()}>
            다음 문제
          </button>
          {grade && grade.firstWrong >= 0 && (
            <button className="ghost" onClick={wrongStepsToCard}>
              틀린 단계 암기 카드로 만들기
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
