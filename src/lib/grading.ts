import type {
  Annotation,
  EssayQuestion,
  GradeItem,
  GradeResult,
} from "./types.ts";
import { effectiveItemScore, finalGradeTotal } from "./score.ts";

export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

const OUTLINE_MARKERS = [
  /^(Ⅰ|Ⅱ|Ⅲ|Ⅳ|Ⅴ|1\.|2\.|3\.|4\.|5\.|가\.|나\.|다\.|라\.|마\.)/m,
  /(서론|본론|결론|검토|결어)/,
];

/**
 * 규칙 기반 자가 채점: AI 키가 없을 때 쓰는 참고용 채점.
 * 채점기준표 키워드 포함 여부, 분량, 목차 표지를 검사해
 * 항목별 점수와 문단 단위 첨삭을 만든다.
 * 법령 근거 항목은 근거 조문을 제시할 수 없으면 감점 대신 "확인 필요"로 표시한다.
 */
/** 문제문·예시 목차에서 채점 키워드 자동 추출 (배치 76, 오염 차단 배치 77) */
// 예시 목차의 안내 문구("공식 채점기준 아님" 등)에서 뽑힌 오염 키워드와
// 조사 붙은 형태를 걸러, 문제문 베끼기가 예시 목차보다 잘 받는 왜곡을 줄인다.
const DERIVE_STOP_TERMS = new Set([
  "채점기준", "모범답안", "예시목차", "직접작성", "공식", "해설", "키워드",
  // 법령명 정규식 파편(배치 78 실측: 지방법·관련법·특례법 등)
  "관련법", "지방법", "특례법", "해당법", "관계법",
  "다음", "문제", "경우", "대해", "관해", "설명", "검토", "하시오", "답하시오",
  "출처", "직접", "작성", "예시", "목차", "기준", "항목", "내용", "사항",
]);
const PARTICLE_SUFFIX = /(에서는|에서|으로|에게|까지|부터|은|는|이|가|을|를|의|에|로|와|과|도|만)$/;
function stripParticle(word: string): string {
  const stripped = word.replace(PARTICLE_SUFFIX, "");
  return stripped.length >= 2 ? stripped : word;
}
const CALC_TERMS = [
  "공시지가기준법", "거래사례비교법", "수익환원법", "원가법", "개발법",
  "시산가액", "기준시점", "사정보정", "시점수정", "지역요인", "개별요인",
  "요인비교", "순수익", "환원율", "재조달원가", "감가수정", "표준지",
  "비교표준지", "최종 감정평가액", "감정평가액", "단위면적", "면적",
];
const LOGIC_TERMS = ["요건", "적용", "인과관계", "따라서", "결론", "검토", "판단"];
const STRUCTURE_TERMS = ["서론", "본론", "결론", "목차", "Ⅰ", "Ⅱ", "Ⅲ"];

export function deriveRubricKeywords(
  essay: EssayQuestion,
  axis: "law" | "ai",
  rubricId?: string,
): string[] {
  // 안내 문구를 먼저 지워 오염 키워드가 추출되지 않게 한다.
  const model = (essay.modelAnswer ?? "")
    .replace(/공식\s*(채점기준|모범답안)[^\n.]*/g, " ")
    .replace(/직접\s*작성[^\n.]*/g, " ");
  const text = `${essay.prompt} ${model}`;
  const terms = new Set<string>();
  for (const m of text.matchAll(/「([^」]{2,30})」/g)) terms.add(m[1].replace(/\s/g, ""));
  for (const m of text.matchAll(/[가-힣]{2,}(?:법률|법|령|규칙|조례)/g)) terms.add(m[0]);
  for (const m of text.matchAll(/제\s*\d+\s*조(?:의\s*\d+)?/g)) terms.add(m[0].replace(/\s/g, ""));
  const lawTerms = [...terms].filter(
    (t) => t.length >= 2 && t.length <= 20 && !DERIVE_STOP_TERMS.has(t),
  );
  // 배치 78: 축 공유가 아니라 항목별로 다른 키워드셋을 쓴다.
  if (rubricId === "calc" || rubricId === "data-calc") {
    const found = CALC_TERMS.filter((t) => text.includes(t));
    if (found.length > 0) return found.slice(0, 8);
  }
  if (axis === "law" && lawTerms.length > 0) return lawTerms.slice(0, 8);
  if (rubricId === "logic") {
    const found = LOGIC_TERMS.filter((t) => model.includes(t) || t === "결론");
    return [...new Set(found)].slice(0, 6);
  }
  if (rubricId === "structure") return STRUCTURE_TERMS.slice(0, 5);
  // 법령 축 키워드가 0개면(43문항) 예시 목차 핵심 용어로 폴백해
  // 만점 상한이 구조적으로 잘리지 않게 한다. 확인 필요 표시는 유지된다.
  // AI 축: 예시 목차의 핵심 명사를 우선한다. 문제문에서 뽑으면 문제문을
  // 그대로 베낀 답안이 만점에 가까워지는 왜곡이 생긴다(배치 77 실측).
  const source = model.trim().length >= 20 ? model : essay.prompt;
  const freq = new Map<string, number>();
  for (const raw of source.match(/[가-힣]{2,10}/g) ?? []) {
    const w = stripParticle(raw);
    if (w.length < 2 || DERIVE_STOP_TERMS.has(w)) continue;
    if (/(하시오|답하시오|설명하시오)$/.test(w)) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
}

export function ruleBasedGrade(
  essay: EssayQuestion,
  answerText: string,
  now: string = new Date().toISOString(),
): GradeResult {
  const paragraphs = splitParagraphs(answerText);
  const annotations: Annotation[] = [];
  const items: GradeItem[] = [];

  for (const rubric of essay.rubric) {
    // 배치 76: 공식 2차 기출 rubric은 키워드가 비어 있어 중간값 0.5로
    // 답안과 무관하게 항상 15/30이 됐다. 문제문·예시 목차에서 법령명·
    // 조문·핵심 용어를 자동 추출해 실제 포함 여부로 채점하고, 추출도
    // 안 되면 0점+확인 필요로 표시한다(빈 답안은 0점).
    const keywords = rubric.keywords.length > 0 ? rubric.keywords : deriveRubricKeywords(essay, rubric.axis, rubric.id);
    const found = keywords.filter((k) => answerText.includes(k));
    const missing = keywords.filter((k) => !answerText.includes(k));
    const ratio = keywords.length === 0 ? 0 : found.length / keywords.length;
    const score = Math.round(rubric.maxScore * ratio * 10) / 10;
    items.push({
      rubricId: rubric.id,
      name: rubric.name,
      axis: rubric.axis,
      score,
      maxScore: rubric.maxScore,
      reason:
        keywords.length === 0
          ? "채점 키워드를 추출하지 못해 0점으로 두고 확인 필요로 표시했습니다. 기준표에 키워드를 넣으면 채점됩니다."
          : `${rubric.keywords.length === 0 ? "문제문에서 자동 추출한 " : ""}핵심 키워드 ${keywords.length}개 중 ${found.length}개 포함 (${found.join(", ") || "없음"})`,
      legalBasis: rubric.legalBasis,
      missingKeywords: missing,
      // 법령 근거를 제시할 수 없는 법령 축 항목은 감점 확정으로 보지 않고
      // 확인 필요로 표시한다(근거 없는 감점 금지 원칙).
      needsCheck:
        keywords.length === 0 ||
        (rubric.axis === "law" && rubric.keywords.length === 0) ||
        (rubric.axis === "law" && !rubric.legalBasis)
          ? true
          : undefined,
    });

    if (missing.length > 0) {
      annotations.push({
        paragraphIndex: paragraphs.length > 0 ? paragraphs.length - 1 : -1,
        kind: "missing",
        axis: rubric.axis,
        text: `「${rubric.name}」에서 빠진 키워드: ${missing.join(", ")}`,
        suggestion: `이 쟁점을 다루는 문단을 추가하고 ${missing[0]} 등을 명시하세요.`,
        // 근거 조문이 없으면 감점 폭을 확정 수치로 표시하지 않는다.
        scoreImpact: rubric.axis === "law" && !rubric.legalBasis ? 0 : -(rubric.maxScore - score),
        needsCheck: rubric.axis === "law" && !rubric.legalBasis,
      });
    } else if (keywords.length > 0) {
      const idx = paragraphs.findIndex((p) =>
        keywords.some((k) => p.includes(k)),
      );
      annotations.push({
        paragraphIndex: idx >= 0 ? idx : 0,
        kind: "good",
        axis: rubric.axis,
        text: `「${rubric.name}」 핵심 키워드를 모두 포함했습니다.`,
        scoreImpact: score,
      });
    }
  }

  // 분량 검사
  const charCount = answerText.replace(/\s/g, "").length;
  if (charCount < 400) {
    annotations.push({
      paragraphIndex: -1,
      kind: "structure",
      axis: "ai",
      text: `분량이 짧습니다(공백 제외 ${charCount}자). 쟁점별 근거와 적용을 늘리세요.`,
      scoreImpact: 0,
    });
  }
  // 목차 검사
  const hasOutline = OUTLINE_MARKERS.some((re) => re.test(answerText));
  if (!hasOutline) {
    annotations.push({
      paragraphIndex: 0,
      kind: "structure",
      axis: "ai",
      text: "목차 표지(Ⅰ, 1., 서론/결론 등)가 보이지 않습니다. 목차를 세워 쟁점 순서를 드러내세요.",
      suggestion: "예: Ⅰ. 서론 Ⅱ. 쟁점 검토 Ⅲ. 사안 적용 Ⅳ. 결론",
      scoreImpact: 0,
    });
  }
  // 법조문 인용 표지 검사
  const citesLaw = /제\s*\d+\s*조/.test(answerText);
  const hasLawRubric = essay.rubric.some((r) => r.axis === "law");
  if (hasLawRubric && !citesLaw) {
    annotations.push({
      paragraphIndex: -1,
      kind: "law-error",
      axis: "law",
      text: "법령 근거 항목이 있는데 조문 인용(제○조)이 보이지 않습니다. 근거 조문을 명시하세요. (원문 대조 전이라 감점하지 않고 확인 필요로 표시)",
      scoreImpact: 0,
      needsCheck: true,
    });
  }

  const total = Math.round(items.reduce((s, i) => s + i.score, 0) * 10) / 10;
  const maxTotal = items.reduce((s, i) => s + i.maxScore, 0);
  return {
    total,
    maxTotal,
    items,
    annotations,
    summary:
      "규칙 기반 자가 채점(참고용): 키워드·분량·목차만 검사했습니다. 논리 전개와 법령 적용의 정확성은 AI 채점 또는 본인 검토로 확인하세요.",
    provider: "rule-based",
    referenceOnly: true,
    gradedAt: now,
  };
}

/** AI 응답 JSON을 GradeResult 형태로 방어적으로 정규화한다. 실패하면 null. */
export function normalizeAiGrade(
  raw: unknown,
  essay: EssayQuestion,
  provider: string,
  now: string = new Date().toISOString(),
): GradeResult | null {
  if (typeof raw !== "object" || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: GradeItem[] = essay.rubric.map((rubric) => {
    const found = rawItems.find(
      (i) =>
        typeof i === "object" &&
        i !== null &&
        (i as Record<string, unknown>).rubricId === rubric.id,
    ) as Record<string, unknown> | undefined;
    const scoreNum = typeof found?.score === "number" && Number.isFinite(found.score) ? found.score : 0;
    return {
      rubricId: rubric.id,
      name: rubric.name,
      axis: rubric.axis,
      score: Math.round(Math.max(0, Math.min(rubric.maxScore, scoreNum)) * 10) / 10,
      maxScore: rubric.maxScore,
      reason: typeof found?.reason === "string" ? found.reason : "근거 미제시",
      legalBasis:
        typeof found?.legalBasis === "string" ? found.legalBasis : rubric.legalBasis,
      missingKeywords: Array.isArray(found?.missingKeywords)
        ? found.missingKeywords.filter((k): k is string => typeof k === "string")
        : [],
      needsCheck:
        rubric.axis === "law" &&
        !(typeof found?.legalBasis === "string" && found.legalBasis.trim()) &&
        !rubric.legalBasis
          ? true
          : undefined,
    };
  });
  const rawAnnotations = Array.isArray(obj.annotations) ? obj.annotations : [];
  const kinds = ["good", "missing", "law-error", "structure", "suggestion"];
  const annotations: Annotation[] = rawAnnotations
    .filter((a): a is Record<string, unknown> => typeof a === "object" && a !== null)
    .slice(0, 50)
    .map((a) => ({
      paragraphIndex:
        typeof a.paragraphIndex === "number" && Number.isFinite(a.paragraphIndex)
          ? Math.max(-1, Math.floor(a.paragraphIndex))
          : -1,
      kind: (kinds.includes(String(a.kind)) ? a.kind : "structure") as Annotation["kind"],
      axis: (a.axis === "law" ? "law" : "ai") as Annotation["axis"],
      text: typeof a.text === "string" ? a.text.slice(0, 1000) : "",
      suggestion: typeof a.suggestion === "string" ? a.suggestion : undefined,
      scoreImpact: typeof a.scoreImpact === "number" && Number.isFinite(a.scoreImpact) ? Math.max(-100, Math.min(100, a.scoreImpact)) : 0,
      needsCheck: a.needsCheck === true,
    }))
    .filter((a) => a.text.length > 0);
  const total = Math.round(items.reduce((s, i) => s + i.score, 0) * 10) / 10;
  return {
    total,
    maxTotal: items.reduce((s, i) => s + i.maxScore, 0),
    items,
    annotations,
    summary: typeof obj.summary === "string" ? obj.summary : "",
    provider,
    referenceOnly: true,
    gradedAt: now,
  };
}

export type AnnotationFilter = "all" | "deduction" | "good" | "law" | "ai";

/** 첨삭 필터 (PRD: 전체/감점만/잘 쓴 부분만/법령 근거만/AI 판단만) */
export function filterAnnotations(annotations: Annotation[], filter: AnnotationFilter): Annotation[] {
  switch (filter) {
    case "deduction": return annotations.filter((a) => a.scoreImpact < 0 || a.kind === "missing" || a.kind === "law-error");
    case "good": return annotations.filter((a) => a.kind === "good");
    case "law": return annotations.filter((a) => a.axis === "law");
    case "ai": return annotations.filter((a) => a.axis === "ai");
    default: return annotations;
  }
}

/** 사용자 조정 점수를 반영한 최종 총점 */
export function finalTotal(grade: GradeResult): number {
  return finalGradeTotal(grade);
}

export function hasAdjustment(grade: GradeResult): boolean {
  return grade.items.some((i) => typeof i.adjustedScore === "number");
}

/** 같은 답안 재채점 편차: 조정 점수를 반영한 최종 총점·항목 점수 기준(배치 30) */
export function gradeVariance(a: GradeResult, b: GradeResult): { totalDiff: number; maxItemDiff: number; itemName: string } {
  let maxItemDiff = 0; let itemName = "";
  for (const item of a.items) {
    const other = b.items.find((i) => i.rubricId === item.rubricId);
    if (!other) continue;
    const diff = Math.abs(effectiveItemScore(item) - effectiveItemScore(other));
    if (diff > maxItemDiff) { maxItemDiff = diff; itemName = item.name; }
  }
  return { totalDiff: Math.round(Math.abs(finalGradeTotal(a) - finalGradeTotal(b)) * 10) / 10, maxItemDiff: Math.round(maxItemDiff * 10) / 10, itemName };
}

/** 빠진 쟁점·키워드를 암기 카드 초안으로 (PRD 6.4 자동 생성) */
export function missingToCards(grade: GradeResult): { front: string; back: string; kind: string }[] {
  return grade.items
    .filter((i) => i.missingKeywords.length > 0)
    .map((i) => ({
      front: `논술 쟁점 「${i.name}」에서 빠뜨리기 쉬운 키워드는?`,
      back: `${i.missingKeywords.join(", ")}${i.legalBasis ? `\n근거: ${i.legalBasis}` : ""}`,
      kind: i.axis === "law" ? "법규 조문" : "이론 키워드",
    }));
}
