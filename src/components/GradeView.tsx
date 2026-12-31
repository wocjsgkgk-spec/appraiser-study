"use client";

import { useState } from "react";
import {
  filterAnnotations,
  finalTotal,
  hasAdjustment,
  splitParagraphs,
  type AnnotationFilter,
} from "@/lib/grading";
import { revisionParts, revisionStats } from "@/lib/revision";
import type { Annotation, Axis, GradeResult } from "@/lib/types";
import { ANNOTATION_LABEL, AXIS_LABEL } from "./shared";
import Markdown from "./Markdown";

const FILTERS: { id: AnnotationFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "deduction", label: "감점만" },
  { id: "good", label: "잘 쓴 부분만" },
  { id: "law", label: "법령 근거만" },
  { id: "ai", label: "AI 판단만" },
];

export interface GradeViewActions {
  /** 항목 점수 조정 저장 */
  onAdjust?: (rubricId: string, score: number | undefined, reason: string) => void;
  /** 첨삭 수용/반박/보류 기록. annotationIndex는 grade.annotations 기준 */
  onVerdict?: (annotationIndex: number, verdict: Annotation["verdict"], reason: string) => void;
  /** 빠진 쟁점을 암기 카드로 */
  onMissingCards?: () => void;
  modelAnswer?: string;
}

export default function GradeView({
  text,
  grade,
  prevText,
  actions,
}: {
  text: string;
  grade: GradeResult;
  prevText?: string;
  actions?: GradeViewActions;
}) {
  const [filter, setFilter] = useState<AnnotationFilter>("all");
  const [originalOnly, setOriginalOnly] = useState(false);
  const [showModel, setShowModel] = useState(false);
  const [adjustDraft, setAdjustDraft] = useState<Record<string, string>>({});
  const [reasonDraft, setReasonDraft] = useState<Record<string, string>>({});

  const paragraphs = splitParagraphs(text);
  const visible = originalOnly ? [] : filterAnnotations(grade.annotations, filter);
  const visibleSet = new Set(visible);
  // 문단 번호가 범위를 벗어난 첨삭(AI 응답 오류)도 버리지 않고 전체 첨삭으로 보여준다.
  const whole = visible.filter(
    (a) => a.paragraphIndex < 0 || a.paragraphIndex >= paragraphs.length,
  );
  const revision = prevText && prevText !== text ? revisionStats(prevText, text) : null;
  const revisionList = revision && prevText ? revisionParts(prevText, text) : [];
  const adjusted = hasAdjustment(grade);

  function renderAnnotation(a: Annotation, key: string) {
    const idx = grade.annotations.indexOf(a);
    return (
      <div key={key} className={`annotation ${a.kind}`}>
        <span className={a.axis === "law" ? "badge law" : "badge"}>
          {AXIS_LABEL[a.axis]}
        </span>{" "}
        <strong>{ANNOTATION_LABEL[a.kind] ?? a.kind}</strong>
        {a.scoreImpact !== 0 && (
          <span> ({a.scoreImpact > 0 ? "+" : ""}{a.scoreImpact}점)</span>
        )}
        {a.needsCheck && <span className="badge danger">확인 필요</span>}
        {a.verdict && (
          <span className="badge accent">
            {a.verdict === "accept" ? "수용" : a.verdict === "rebut" ? "반박" : "보류"}
            {a.verdictReason ? `: ${a.verdictReason}` : ""}
          </span>
        )}
        <div>{a.text}</div>
        {a.suggestion && <div className="muted">제안: {a.suggestion}</div>}
        {actions?.onVerdict && (
          <div className="row no-print" style={{ marginTop: 6 }}>
            <input
              style={{ flex: 1, minWidth: 140 }}
              maxLength={500}
              placeholder="수용·반박 사유 (선택)"
              aria-label="첨삭 수용·반박 사유"
              value={reasonDraft[`v${idx}`] ?? ""}
              onChange={(e) => setReasonDraft({ ...reasonDraft, [`v${idx}`]: e.target.value })}
            />
            {(["accept", "rebut", "hold"] as const).map((v) => (
              <button
                key={v}
                className={a.verdict === v ? "primary" : "ghost"}
                aria-pressed={a.verdict === v}
                onClick={() => actions.onVerdict?.(idx, a.verdict === v ? undefined : v, reasonDraft[`v${idx}`] ?? a.verdictReason ?? "")}
              >
                {v === "accept" ? "수용" : v === "rebut" ? "반박" : "보류"}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="card print-area">
      <div className="score-hero">
        <span className="score-value">{adjusted ? finalTotal(grade) : grade.total}</span>
        <span className="score-max">/ {grade.maxTotal}점</span>
        <span className="badge">{grade.provider === "rule-based" ? "규칙 기반 자가 채점" : grade.provider}</span>
        {grade.referenceOnly && <span className="badge law">참고용 점수</span>}
        {actions?.modelAnswer && <span className="badge good">모범답안 보정 자료 있음</span>}
        {adjusted && <span className="badge accent">사용자 조정 반영 (원점수 {grade.total}점)</span>}
      </div>
      <Markdown text={grade.summary} />
      <div className="row no-print">
        <button className="ghost" onClick={() => window.print()}>첨삭 인쇄·PDF 저장</button>
        <button className="ghost" aria-pressed={originalOnly} onClick={() => setOriginalOnly((v) => !v)}>
          {originalOnly ? "첨삭 함께 보기" : "원문만 보기"}
        </button>
        {actions?.modelAnswer && (
          <button className="ghost" aria-pressed={showModel} onClick={() => setShowModel((v) => !v)}>
            {showModel ? "모범답안 닫기" : "모범답안과 비교"}
          </button>
        )}
        {actions?.onMissingCards && grade.items.some((i) => i.missingKeywords.length > 0) && (
          <button className="ghost" onClick={actions.onMissingCards}>빠진 쟁점 암기 카드로 만들기</button>
        )}
      </div>
      {!originalOnly && (
        <div className="row no-print" role="group" aria-label="첨삭 필터">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={filter === f.id ? "primary" : "ghost"}
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
            >
              {f.label} ({filterAnnotations(grade.annotations, f.id).length})
            </button>
          ))}
        </div>
      )}

      <h3>답안지 위 첨삭</h3>
      {paragraphs.map((p, i) => (
        <div key={i}>
          <div className="paragraph">
            <span className="muted">[문단 {i + 1}] </span>
            {p}
          </div>
          {grade.annotations
            .filter((a) => a.paragraphIndex === i && visibleSet.has(a))
            .map((a, j) => renderAnnotation(a, `${i}-${j}`))}
        </div>
      ))}
      {whole.map((a, j) => renderAnnotation(a, `whole-${j}`))}
      {!originalOnly && visible.length === 0 && (
        <p className="muted">이 필터에 해당하는 첨삭이 없습니다.</p>
      )}

      {showModel && actions?.modelAnswer && (
        <>
          <h3>모범답안·채점안과 나란히 비교</h3>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 240 }}>
              <strong>내 답안</strong>
              <div className="paragraph">{text}</div>
            </div>
            <div style={{ flex: 1, minWidth: 240 }}>
              <strong>모범답안</strong>
              <div className="paragraph">{actions.modelAnswer}</div>
            </div>
          </div>
        </>
      )}

      {revision && prevText && (
        <>
          <h3>이전 답안과 비교 (추가 {revision.addedChars}자 · 삭제 {revision.removedChars}자)</h3>
          <div className="paragraph" aria-label="이전 답안 대비 변경">
            {revisionList.map((part, i) =>
              part.kind === "same" ? (
                <span key={i}>{part.text}</span>
              ) : part.kind === "added" ? (
                <ins key={i} className="diff-add">{part.text}</ins>
              ) : (
                <del key={i} className="diff-del">{part.text}</del>
              ),
            )}
          </div>
        </>
      )}

      <h3>항목별 점수표</h3>
      {(["law", "ai"] as Axis[]).map((axis) => (
        <div key={axis}>
          <h3>{AXIS_LABEL[axis]} 항목</h3>
          <table>
            <thead>
              <tr><th>항목</th><th>점수</th><th>근거</th>{actions?.onAdjust && <th className="no-print">내 조정</th>}</tr>
            </thead>
            <tbody>
              {grade.items
                .filter((i) => i.axis === axis)
                .map((i) => (
                  <tr key={i.rubricId}>
                    <td>{i.name}</td>
                    <td>
                      {typeof i.adjustedScore === "number" ? (
                        <><strong>{i.adjustedScore}</strong> / {i.maxScore} <span className="muted">(원점수 {i.score})</span></>
                      ) : (
                        <>{i.score} / {i.maxScore}</>
                      )}
                      {i.adjustReason && <div className="muted">조정 사유: {i.adjustReason}</div>}
                    </td>
                    <td>
                      {i.reason}
                      {i.legalBasis && <div className="muted">근거: {i.legalBasis}</div>}
                      {i.needsCheck && <div><span className="badge danger">확인 필요</span> <span className="muted">근거 조문을 제시할 수 없어 감점을 확정하지 않은 항목입니다. 원문을 대조해 조정하세요.</span></div>}
                      {i.missingKeywords.length > 0 && (
                        <div className="muted">빠진 키워드: {i.missingKeywords.join(", ")}</div>
                      )}
                    </td>
                    {actions?.onAdjust && (
                      <td className="no-print">
                        <div className="row">
                          <input
                            type="number" min={0} max={i.maxScore} step={0.5} style={{ width: 76 }}
                            aria-label={`${i.name} 조정 점수`}
                            placeholder={String(i.adjustedScore ?? i.score)}
                            value={adjustDraft[i.rubricId] ?? ""}
                            onChange={(e) => setAdjustDraft({ ...adjustDraft, [i.rubricId]: e.target.value })}
                          />
                          <input
                            style={{ width: 130 }} maxLength={500} placeholder="조정 사유"
                            aria-label={`${i.name} 조정 사유`}
                            value={reasonDraft[i.rubricId] ?? ""}
                            onChange={(e) => setReasonDraft({ ...reasonDraft, [i.rubricId]: e.target.value })}
                          />
                          <button
                            className="ghost"
                            onClick={() => {
                              const raw = adjustDraft[i.rubricId];
                              if (raw === undefined || raw === "") return;
                              const score = Math.max(0, Math.min(i.maxScore, Number(raw)));
                              if (Number.isFinite(score)) actions.onAdjust?.(i.rubricId, score, reasonDraft[i.rubricId] ?? "");
                            }}
                          >
                            조정 저장
                          </button>
                          {typeof i.adjustedScore === "number" && (
                            <button className="ghost" onClick={() => actions.onAdjust?.(i.rubricId, undefined, "")}>
                              조정 취소
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}
      <p className="muted">
        AI·규칙 채점은 실제 채점위원 점수와 다를 수 있습니다. 상대 비교와 약점 파악용으로 쓰세요.
        점수를 직접 조정하면 조정된 점수가 최종 기록이 됩니다.
      </p>
    </div>
  );
}
