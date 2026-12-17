"use client";

import { splitParagraphs } from "@/lib/grading";
import { revisionParts, revisionStats } from "@/lib/revision";
import type { Axis, GradeResult } from "@/lib/types";
import { ANNOTATION_LABEL, AXIS_LABEL } from "./shared";
import Markdown from "./Markdown";

export default function GradeView({ text, grade, prevText }: { text: string; grade: GradeResult; prevText?: string }) {
  const paragraphs = splitParagraphs(text);
  // 문단 번호가 범위를 벗어난 첨삭(AI 응답 오류)도 버리지 않고 전체 첨삭으로 보여준다.
  const whole = grade.annotations.filter(
    (a) => a.paragraphIndex < 0 || a.paragraphIndex >= paragraphs.length,
  );
  const revision = prevText && prevText !== text ? revisionStats(prevText, text) : null;
  const revisionList = revision && prevText ? revisionParts(prevText, text) : [];
  return (
    <div className="card print-area">
      <div className="score-hero">
        <span className="score-value">{grade.total}</span>
        <span className="score-max">/ {grade.maxTotal}점</span>
        <span className="badge">{grade.provider === "rule-based" ? "규칙 기반 자가 채점" : grade.provider}</span>
        {grade.referenceOnly && <span className="badge law">참고용 점수</span>}
      </div>
      <Markdown text={grade.summary} />
      <button className="ghost no-print" onClick={() => window.print()}>첨삭 인쇄·PDF 저장</button>

      <h3>답안지 위 첨삭</h3>
      {paragraphs.map((p, i) => (
        <div key={i}>
          <div className="paragraph">
            <span className="muted">[문단 {i + 1}] </span>
            {p}
          </div>
          {grade.annotations
            .filter((a) => a.paragraphIndex === i)
            .map((a, j) => (
              <div key={j} className={`annotation ${a.kind}`}>
                <span className={a.axis === "law" ? "badge law" : "badge"}>
                  {AXIS_LABEL[a.axis]}
                </span>{" "}
                <strong>{ANNOTATION_LABEL[a.kind] ?? a.kind}</strong>
                {a.scoreImpact !== 0 && (
                  <span> ({a.scoreImpact > 0 ? "+" : ""}{a.scoreImpact}점)</span>
                )}
                {a.needsCheck && <span className="badge danger">확인 필요</span>}
                <div>{a.text}</div>
                {a.suggestion && <div className="muted">제안: {a.suggestion}</div>}
              </div>
            ))}
        </div>
      ))}
      {whole.map((a, j) => (
        <div key={j} className={`annotation ${a.kind}`}>
          <span className={a.axis === "law" ? "badge law" : "badge"}>{AXIS_LABEL[a.axis]}</span>{" "}
          <strong>{ANNOTATION_LABEL[a.kind] ?? a.kind}</strong>
          {a.needsCheck && <span className="badge danger">확인 필요</span>}
          <div>{a.text}</div>
          {a.suggestion && <div className="muted">제안: {a.suggestion}</div>}
        </div>
      ))}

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
              <tr><th>항목</th><th>점수</th><th>근거</th></tr>
            </thead>
            <tbody>
              {grade.items
                .filter((i) => i.axis === axis)
                .map((i) => (
                  <tr key={i.rubricId}>
                    <td>{i.name}</td>
                    <td>{i.score} / {i.maxScore}</td>
                    <td>
                      {i.reason}
                      {i.legalBasis && <div className="muted">근거: {i.legalBasis}</div>}
                      {i.missingKeywords.length > 0 && (
                        <div className="muted">빠진 키워드: {i.missingKeywords.join(", ")}</div>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ))}
      <p className="muted">
        AI·규칙 채점은 실제 채점위원 점수와 다를 수 있습니다. 상대 비교와 약점 파악용으로 쓰세요.
      </p>
    </div>
  );
}
