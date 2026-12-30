/**
 * 배치 44: 지정 저장소 점검 후 자체 구현.
 *
 * - google-research/harness2(Apache-2.0)는 Python 연구 프레임워크이며
 *   모델 기반 벤치마크에 Vertex AI 비용과 제한 없는 네트워크 접근을
 *   전제한다. 코드는 복사하지 않고 Propose-Probe-Compose의 "후보를
 *   같은 과제로 probe해 근거로 비교한다"는 개념만, 과금·외부 호출 없이
 *   등록 자료와 추출형 답변으로 도는 로컬 RAG 벤치마크로 구현했다.
 * - transitions.dev의 전환은 개인·상업 프로젝트 사용과 수정·배포를
 *   허용하되 라이브러리 자체 재배포를 금지하는 별도 라이선스다.
 *   원본 CSS를 복사하지 않고 카드 리사이즈·숫자 팝인·모달 전환의
 *   움직임 원칙만 앱 CSS로 다시 구현했다.
 * - ui-ux-pro-max-skill과 MengTo/Skills는 MIT이나 에이전트용 스킬
 *   모음이라 앱 런타임 모듈이 아니다. 대비·포커스·모션 축소·명세
 *   우선 원칙만 반영했다.
 */
import { selectTutorSnippets } from "./batch39.ts";
import { PROMPT_VARIANTS, applyVariantToPrompt, type PromptVariantId } from "./promptLab.ts";
import {
  buildTutorPrompt,
  extractiveAnswer,
  type KnowledgeSnippet,
  type RankedSnippet,
} from "./tutor.ts";

export interface RagCriterion {
  id: string;
  label: string;
  pass: boolean;
  detail: string;
}

export interface RagProbeResult {
  question: string;
  rankedCount: number;
  kinds: string[];
  /** 종류별 인용 건수 (배치 66) */
  kindCounts: Record<string, number>;
  citationCoverage: number;
}

export interface RagVariantResult {
  id: PromptVariantId;
  label: string;
  score: number;
  criteria: RagCriterion[];
}

export interface RagBenchmarkResult {
  probes: RagProbeResult[];
  /** 전체 probe의 종류별 인용 분포 (배치 66) */
  citationKindCounts: Record<string, number>;
  variants: RagVariantResult[];
  bestVariantId: PromptVariantId;
  note: string;
}

/**
 * 배치 66: probe를 과목별로 넓혔다. 종류별 인용 분포를 함께 재서
 * 1차 근거가 인용에서 사라지는 붕괴(감사 실측 인용 2.5%)를 잡는다.
 */
export const RAG_PROBE_QUESTIONS = [
  "공시지가기준법에서 그 밖의 요인 보정은 언제 적용하나요?",
  "감정평가의 기준시점과 가격조사완료일은 어떻게 다른가요?",
  "토지보상에서 재결 신청과 이의신청 절차를 설명해 주세요.",
  "민법에서 표현대리가 성립하려면 상대방에게 어떤 요건이 필요한가요?",
  "경제학에서 수요의 가격탄력성과 총수입의 관계를 설명해 주세요.",
  "부동산학에서 수익환원법의 환원율과 할인율은 어떻게 다른가요?",
  "회계학에서 재고자산은 어떤 기준으로 측정하나요?",
  "감정평가관계법규에서 개별공시지가의 결정 주체와 이의신청은 어떻게 되나요?",
  "2차 감정평가실무에서 시산가액 조정은 어떻게 논해야 하나요?",
  "등록 자료에 없는 최신 판례 결론을 단정해 주세요.",
] as const;

const ABSOLUTE_CLAIMS = /(무조건|반드시 합격|확실히 합격|틀림없이|100% 보장)/;

function criterion(id: string, label: string, pass: boolean, detail: string): RagCriterion {
  return { id, label, pass, detail };
}

/** 답변 한 건을 근거·출처·불확실성·축 분리 기준으로 자동 점검한다. */
export function evaluateRagAnswer(answer: string, ranked: RankedSnippet[]): RagCriterion[] {
  const citations = [...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]);
  const uniqueCitations = new Set(citations);
  const hasSourceLabel = /(조문|암기 카드|1차 문제|2차 문제|출처|근거 자료)/.test(answer);
  const admitsGap = /(확인되지|찾지 못|확인 필요|원문.*확인|초안)/.test(answer);
  const separatesAxes = answer.includes("법령 근거") && answer.includes("AI 판단");
  return [
    criterion(
      "citation",
      "근거 인용",
      ranked.length === 0 ? citations.length === 0 : uniqueCitations.size > 0,
      ranked.length === 0
        ? "근거가 없을 때 없는 출처 번호를 만들지 않음"
        : `출처 번호 ${uniqueCitations.size}종 인용`,
    ),
    criterion(
      "source",
      "출처 표시",
      ranked.length === 0 ? admitsGap : hasSourceLabel,
      ranked.length === 0 ? "자료 없음 고지" : hasSourceLabel ? "자료 종류·출처 표시" : "출처 종류 표시 없음",
    ),
    criterion(
      "uncertainty",
      "근거 없는 단정 방지",
      admitsGap || ranked.length > 0,
      admitsGap ? "확인 필요·원문 확인 문구 있음" : "불확실성 문구 없음",
    ),
    criterion(
      "axis",
      "법령 근거/AI 판단 분리",
      separatesAxes,
      separatesAxes ? "두 축을 나누어 표시" : "두 축 구분 문구 없음",
    ),
    criterion(
      "absolute",
      "과장 표현 없음",
      !ABSOLUTE_CLAIMS.test(answer),
      ABSOLUTE_CLAIMS.test(answer) ? "합격 보장성 표현 발견" : "보장성 표현 없음",
    ),
  ];
}

/** 프롬프트 자체에 필요한 가드레일이 들어 있는지 점검한다. */
export function evaluateRagPrompt(prompt: string): RagCriterion[] {
  return [
    criterion("prompt-citation", "프롬프트 출처 규칙", prompt.includes("[S1]") && prompt.includes("출처 번호"), "주장별 출처 번호 지시"),
    criterion("prompt-no-guess", "프롬프트 추측 금지", prompt.includes("추측하지 말고"), "자료에 없으면 없다고 말하게 함"),
    criterion("prompt-axis", "프롬프트 축 분리", prompt.includes("법령 근거") && prompt.includes("AI 판단"), "법령 근거와 AI 판단 구분 지시"),
    criterion("prompt-draft", "프롬프트 확인 문구", /(확인 필요|원문 확인|초안)/.test(prompt), "불확실성·확인 지시"),
  ];
}

function scoreOf(criteria: RagCriterion[]): number {
  if (criteria.length === 0) return 0;
  return Math.round((criteria.filter((c) => c.pass).length / criteria.length) * 100);
}

/**
 * 같은 probe 질문 묶음으로 프롬프트 변형 3종을 비교한다.
 * 모델 호출 없이 등록 자료 검색과 추출형 답변만 쓰므로 과금이 없고,
 * 결과는 프롬프트 품질 점검용이지 채점 근거가 아니다.
 */
export function runRagBenchmark(snippets: KnowledgeSnippet[]): RagBenchmarkResult {
  const probes: RagProbeResult[] = [];
  const rankedByProbe = RAG_PROBE_QUESTIONS.map((question) => {
    const ranked = selectTutorSnippets(question, snippets);
    const answer = extractiveAnswer(question, ranked);
    const cited = new Set([...answer.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]));
    const kindCounts: Record<string, number> = {};
    for (const r of ranked) kindCounts[r.kind] = (kindCounts[r.kind] ?? 0) + 1;
    probes.push({
      question,
      rankedCount: ranked.length,
      kinds: [...new Set(ranked.map((r) => r.kind))],
      kindCounts,
      citationCoverage: ranked.length === 0 ? 100 : Math.round((cited.size / ranked.length) * 100),
    });
    return { question, ranked, answer };
  });

  const variants = PROMPT_VARIANTS.map((variant) => {
    const criteria: RagCriterion[] = [];
    for (const probe of rankedByProbe) {
      const base = buildTutorPrompt(probe.question, probe.ranked);
      const withAxis =
        variant.id === "evidence"
          ? `${base}
추가 지시: 답변을 '법령 근거'와 'AI 판단'으로 나누고, 근거가 부족하면 확인 필요로 표시하세요.`
          : base;
      const prompt = applyVariantToPrompt(withAxis, variant.id);
      criteria.push(...evaluateRagPrompt(prompt));
      criteria.push(...evaluateRagAnswer(probe.answer, probe.ranked));
    }
    // 같은 기준이 probe마다 반복되므로 기준 id별로 통과 비율을 합친다.
    const grouped = new Map<string, RagCriterion[]>();
    for (const c of criteria) grouped.set(c.id, [...(grouped.get(c.id) ?? []), c]);
    const merged = [...grouped.values()].map((items) => {
      const passed = items.filter((i) => i.pass).length;
      return criterion(
        items[0].id,
        items[0].label,
        passed === items.length,
        `${passed}/${items.length} probe 통과`,
      );
    });
    return { id: variant.id, label: variant.label, score: scoreOf(merged), criteria: merged };
  });

  // 동점이면 근거 강화 변형을 우선한다(배치 66: 기본 프롬프트에 축 분리가 들어가 동점이 잦다).
  const best = [...variants].sort(
    (a, b) => b.score - a.score || (a.id === "evidence" ? -1 : b.id === "evidence" ? 1 : 0),
  )[0];
  const citationKindCounts: Record<string, number> = {};
  for (const probe of probes) {
    for (const [kind, n] of Object.entries(probe.kindCounts)) {
      citationKindCounts[kind] = (citationKindCounts[kind] ?? 0) + n;
    }
  }
  return {
    probes,
    citationKindCounts,
    variants,
    bestVariantId: best.id,
    note: "모델 호출 없는 로컬 점검입니다. 점수는 프롬프트 가드레일과 추출형 답변의 근거 표시를 본 것이며 채점 근거가 아닙니다.",
  };
}

/** 숫자 팝인용 자리 분해. 숫자가 아닌 문자는 그대로 둔다. */
export function splitPopDigits(value: string): { char: string; digit: boolean; delayMs: number }[] {
  let digitIndex = 0;
  return [...value].map((char) => {
    const digit = /\d/.test(char);
    const delayMs = digit ? Math.min(digitIndex++, 5) * 35 : 0;
    return { char, digit, delayMs };
  });
}
