/**
 * 감정평가 계산 연습 문제 생성·단계 채점.
 * 거래사례비교법·공시지가기준법·수익환원법(직접환원)·원가법(정액법) 4유형.
 * 수치는 직접 만든 연습용이며 seed로 결정적으로 생성된다.
 */

export type CalcKind = "comparison" | "official" | "income" | "cost";

export const CALC_KIND_LABEL: Record<CalcKind, string> = {
  comparison: "거래사례비교법 (비준가격)",
  official: "공시지가기준법 (토지가격)",
  income: "수익환원법 (직접환원)",
  cost: "원가법 (적산가격·정액법)",
};

export interface CalcStep {
  label: string;
  /** 채점 후 공개되는 산식 */
  formula: string;
  expected: number;
  unit: string;
}

export interface CalcProblem {
  id: string;
  kind: CalcKind;
  title: string;
  /** 주어진 조건 목록 */
  givens: { label: string; value: string }[];
  steps: CalcStep[];
  note: string;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rand() * arr.length) % arr.length];
}

const fmt = (n: number) => Math.round(n).toLocaleString("ko-KR");
const round1 = (n: number) => Math.round(n * 10) / 10;

function comparisonProblem(rand: () => number, seed: number): CalcProblem {
  const unitPrice = pick(rand, [2_400_000, 3_000_000, 3_600_000, 4_500_000, 5_200_000]);
  const timePct = pick(rand, [2, 3, 4, 5, -2, -3]);
  const region = pick(rand, [0.95, 0.98, 1.02, 1.05, 1.1]);
  const individual = pick(rand, [0.9, 0.95, 1.0, 1.05, 1.08]);
  const area = pick(rand, [120, 150, 200, 250, 330]);
  const afterTime = unitPrice * (1 + timePct / 100);
  const afterRegion = afterTime * region;
  const unit = afterRegion * individual;
  const totalManwon = (unit * area) / 10_000;
  return {
    id: `calc-${seed}`,
    kind: "comparison",
    title: "거래사례비교법으로 대상 토지의 비준가격을 구하시오. (연습용 수치)",
    givens: [
      { label: "거래사례 단가", value: `${fmt(unitPrice)}원/㎡` },
      { label: "시점수정", value: `${timePct > 0 ? "+" : ""}${timePct}%` },
      { label: "지역요인 비교치", value: String(region) },
      { label: "개별요인 비교치", value: String(individual) },
      { label: "대상 토지 면적", value: `${area}㎡` },
    ],
    steps: [
      {
        label: "시점수정 후 단가",
        formula: `${fmt(unitPrice)} × (1 ${timePct >= 0 ? "+" : "-"} ${Math.abs(timePct)}/100)`,
        expected: Math.round(afterTime),
        unit: "원/㎡",
      },
      {
        label: "지역요인 적용 후 단가",
        formula: `${fmt(afterTime)} × ${region}`,
        expected: Math.round(afterRegion),
        unit: "원/㎡",
      },
      {
        label: "개별요인 적용 후 비준단가",
        formula: `${fmt(afterRegion)} × ${individual}`,
        expected: Math.round(unit),
        unit: "원/㎡",
      },
      {
        label: "비준가격",
        formula: `${fmt(unit)}원/㎡ × ${area}㎡ ÷ 10,000`,
        expected: Math.round(totalManwon),
        unit: "만원",
      },
    ],
    note: "보정 순서는 사정보정 → 시점수정 → 지역요인 → 개별요인이 원칙이다. 이 문제는 사정보정이 없는 경우다.",
  };
}

function officialProblem(rand: () => number, seed: number): CalcProblem {
  const base = pick(rand, [1_800_000, 2_200_000, 2_750_000, 3_400_000, 4_100_000]);
  const timePct = pick(rand, [1.5, 2, 2.5, 3, 4]);
  const region = pick(rand, [0.97, 1.0, 1.03, 1.06]);
  const individual = pick(rand, [0.92, 0.96, 1.0, 1.04, 1.1]);
  const other = pick(rand, [1.0, 1.05, 1.1, 1.15, 0.95]);
  const area = pick(rand, [100, 165, 200, 264, 400]);
  const afterTime = base * (1 + timePct / 100);
  const afterFactors = afterTime * region * individual;
  const unit = afterFactors * other;
  const totalManwon = (unit * area) / 10_000;
  return {
    id: `calc-${seed}`,
    kind: "official",
    title: "공시지가기준법으로 대상 토지의 가격을 구하시오. (연습용 수치)",
    givens: [
      { label: "표준지 공시지가", value: `${fmt(base)}원/㎡` },
      { label: "시점수정(지가변동률)", value: `+${timePct}%` },
      { label: "지역요인 비교치", value: String(region) },
      { label: "개별요인 비교치", value: String(individual) },
      { label: "그 밖의 요인 보정", value: String(other) },
      { label: "대상 토지 면적", value: `${area}㎡` },
    ],
    steps: [
      {
        label: "시점수정 후 단가",
        formula: `${fmt(base)} × (1 + ${timePct}/100)`,
        expected: Math.round(afterTime),
        unit: "원/㎡",
      },
      {
        label: "지역·개별요인 적용 후 단가",
        formula: `${fmt(afterTime)} × ${region} × ${individual}`,
        expected: Math.round(afterFactors),
        unit: "원/㎡",
      },
      {
        label: "그 밖의 요인 보정 후 단가",
        formula: `${fmt(afterFactors)} × ${other}`,
        expected: Math.round(unit),
        unit: "원/㎡",
      },
      {
        label: "토지가격",
        formula: `${fmt(unit)}원/㎡ × ${area}㎡ ÷ 10,000`,
        expected: Math.round(totalManwon),
        unit: "만원",
      },
    ],
    note: "그 밖의 요인 보정은 보상평가 등에서 공시지가와 시가 격차를 메우는 단계로, 근거 자료 제시가 필요하다.",
  };
}

function incomeProblem(rand: () => number, seed: number): CalcProblem {
  const pgi = pick(rand, [6_000, 8_400, 12_000, 15_600, 24_000]); // 만원/년
  const vacancy = pick(rand, [3, 5, 8, 10]);
  const expenseRatio = pick(rand, [20, 25, 30, 35]);
  const capRate = pick(rand, [4, 4.5, 5, 5.5, 6]);
  const egi = pgi * (1 - vacancy / 100);
  const noi = egi * (1 - expenseRatio / 100);
  const value = noi / (capRate / 100);
  return {
    id: `calc-${seed}`,
    kind: "income",
    title: "직접환원법으로 수익가격을 구하시오. (연습용 수치, 연 단위)",
    givens: [
      { label: "가능총수익(PGI)", value: `${fmt(pgi)}만원/년` },
      { label: "공실·대손 손실률", value: `${vacancy}%` },
      { label: "운영경비율(유효총수익 대비)", value: `${expenseRatio}%` },
      { label: "환원이율", value: `${capRate}%` },
    ],
    steps: [
      {
        label: "유효총수익(EGI)",
        formula: `${fmt(pgi)} × (1 - ${vacancy}/100)`,
        expected: round1(egi),
        unit: "만원",
      },
      {
        label: "순수익(NOI)",
        formula: `${fmt(egi)} × (1 - ${expenseRatio}/100)`,
        expected: round1(noi),
        unit: "만원",
      },
      {
        label: "수익가격",
        formula: `${fmt(noi)} ÷ (${capRate}/100)`,
        expected: Math.round(value),
        unit: "만원",
      },
    ],
    note: "직접환원법은 단일 연도 순수익을 환원이율로 나누는 방식이다. 환원이율 산정 근거(추출법·조성법 등)를 답안에 밝혀야 한다.",
  };
}

function costProblem(rand: () => number, seed: number): CalcProblem {
  const replacement = pick(rand, [30_000, 45_000, 60_000, 80_000, 120_000]); // 만원
  const life = pick(rand, [30, 40, 50]);
  const age = pick(rand, [5, 8, 10, 12, 15, 20].filter((a) => a < life));
  const salvage = pick(rand, [0, 5, 10]); // 잔가율 %
  const depreciable = replacement * (1 - salvage / 100);
  const accumulated = (depreciable * age) / life;
  const value = replacement - accumulated;
  return {
    id: `calc-${seed}`,
    kind: "cost",
    title: "원가법(정액법)으로 건물의 적산가격을 구하시오. (연습용 수치)",
    givens: [
      { label: "재조달원가", value: `${fmt(replacement)}만원` },
      { label: "내용연수", value: `${life}년` },
      { label: "경과연수", value: `${age}년` },
      { label: "잔가율", value: `${salvage}%` },
    ],
    steps: [
      {
        label: "감가상각 대상액",
        formula: `${fmt(replacement)} × (1 - ${salvage}/100)`,
        expected: Math.round(depreciable),
        unit: "만원",
      },
      {
        label: "감가누계액(정액법)",
        formula: `${fmt(depreciable)} × ${age}/${life}`,
        expected: Math.round(accumulated),
        unit: "만원",
      },
      {
        label: "적산가격",
        formula: `${fmt(replacement)} - ${fmt(accumulated)}`,
        expected: Math.round(value),
        unit: "만원",
      },
    ],
    note: "정액법은 매년 같은 금액을 감가한다. 물리적·기능적·경제적 감가요인을 구분해 서술하면 가점 요소다.",
  };
}

const BUILDERS: Record<CalcKind, (rand: () => number, seed: number) => CalcProblem> = {
  comparison: comparisonProblem,
  official: officialProblem,
  income: incomeProblem,
  cost: costProblem,
};

export function generateCalcProblem(kind: CalcKind | "random", seed: number): CalcProblem {
  const rand = rng(seed);
  const kinds = Object.keys(BUILDERS) as CalcKind[];
  const chosen = kind === "random" ? kinds[Math.floor(rand() * kinds.length) % kinds.length] : kind;
  return BUILDERS[chosen](rand, seed);
}

/** "1,234만원" "1234.5" 같은 입력을 숫자로. 못 읽으면 null */
export function parseCalcInput(raw: string): number | null {
  const cleaned = raw.replace(/[,\s]/g, "").replace(/(만원|원\/㎡|원|㎡|%)$/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export interface CalcGrade {
  results: boolean[];
  correct: number;
  total: number;
  /** 처음 틀린 단계 index, 없으면 -1 */
  firstWrong: number;
  /** 입력값 파싱 결과 */
  parsed: (number | null)[];
}

/**
 * 단계 채점: 기대값 대비 상대오차 1%(최소 ±1) 이내면 정답.
 * 앞 단계가 틀리면 뒤 단계도 연쇄로 틀릴 수 있어 firstWrong을 따로 표시한다.
 */
export function gradeCalc(problem: CalcProblem, inputs: string[]): CalcGrade {
  const parsed = problem.steps.map((_, i) => parseCalcInput(inputs[i] ?? ""));
  const results = problem.steps.map((step, i) => {
    const value = parsed[i];
    if (value === null) return false;
    const tolerance = Math.max(1, Math.abs(step.expected) * 0.01);
    return Math.abs(value - step.expected) <= tolerance;
  });
  return {
    results,
    correct: results.filter(Boolean).length,
    total: problem.steps.length,
    firstWrong: results.findIndex((r) => !r),
    parsed,
  };
}
