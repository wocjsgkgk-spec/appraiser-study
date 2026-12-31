/**
 * 감정평가 계산 연습 문제 생성·단계 채점.
 * 거래사례비교법·공시지가기준법·수익환원법(직접환원)·원가법(정액법) 4유형.
 * 수치는 직접 만든 연습용이며 seed로 결정적으로 생성된다.
 */

export type CalcKind =
  | "comparison"
  | "official"
  | "income"
  | "cost"
  | "dcf"
  | "lease"
  | "residual"
  | "development"
  | "inventory"
  | "bond"
  | "multiplier"
  | "elasticity";

export const CALC_KIND_LABEL: Record<CalcKind, string> = {
  comparison: "거래사례비교법 (비준가격)",
  official: "공시지가기준법 (토지가격)",
  income: "수익환원법 (직접환원)",
  cost: "원가법 (적산가격·정액법)",
  dcf: "할인현금흐름분석법 (DCF)",
  lease: "임대사례비교법 (임대료)",
  residual: "토지잔여법 (토지가격)",
  development: "개발법 (분양수입 기준 토지가격)",
  inventory: "회계학 재고자산 (이동평균 단가)",
  bond: "회계학 사채 발행가액 (현재가치)",
  multiplier: "경제학 승수 (정부지출·조세)",
  elasticity: "경제학 수요의 가격탄력성",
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

function dcfProblem(rand: () => number, seed: number): CalcProblem {
  const noi = pick(rand, [8_000, 10_000, 12_000, 15_000]); // 만원/년, 매년 동일 가정
  const years = pick(rand, [3, 5]);
  const discount = pick(rand, [5, 6, 8, 10]); // %
  const terminalCap = pick(rand, [5, 5.5, 6, 6.5]); // %
  const r = discount / 100;
  const annuity = noi * ((1 - Math.pow(1 + r, -years)) / r);
  const terminal = noi / (terminalCap / 100);
  const terminalPv = terminal / Math.pow(1 + r, years);
  const value = annuity + terminalPv;
  return {
    id: `calc-${seed}`,
    kind: "dcf",
    title: "할인현금흐름분석법(DCF)으로 수익가격을 구하시오. (연습용 수치, 매년 순수익 동일 가정)",
    givens: [
      { label: "연 순수익(NOI, 매년 동일)", value: `${fmt(noi)}만원/년` },
      { label: "보유기간", value: `${years}년` },
      { label: "할인율", value: `${discount}%` },
      { label: "기말 환원이율(복귀가격 산정)", value: `${terminalCap}%` },
    ],
    steps: [
      {
        label: "보유기간 순수익의 현재가치 합계",
        formula: `${fmt(noi)} × [1 - (1+${discount}/100)^-${years}] ÷ (${discount}/100)`,
        expected: Math.round(annuity),
        unit: "만원",
      },
      {
        label: "복귀가격(기말 매각가격)",
        formula: `${fmt(noi)} ÷ (${terminalCap}/100)`,
        expected: Math.round(terminal),
        unit: "만원",
      },
      {
        label: "복귀가격의 현재가치",
        formula: `${fmt(terminal)} ÷ (1+${discount}/100)^${years}`,
        expected: Math.round(terminalPv),
        unit: "만원",
      },
      {
        label: "수익가격",
        formula: `${fmt(annuity)} + ${fmt(terminalPv)}`,
        expected: Math.round(value),
        unit: "만원",
      },
    ],
    note: "DCF는 보유기간 현금흐름과 복귀가격을 각각 할인해 합산한다. 순수익 성장 가정이 있으면 연도별로 따로 할인해야 한다.",
  };
}

function leaseProblem(rand: () => number, seed: number): CalcProblem {
  const caseRent = pick(rand, [18_000, 24_000, 30_000, 36_000]); // 원/㎡·월
  const timePct = pick(rand, [1, 2, 3, -1, -2]);
  const region = pick(rand, [0.95, 1.0, 1.05, 1.1]);
  const individual = pick(rand, [0.9, 0.95, 1.0, 1.05]);
  const area = pick(rand, [50, 80, 100, 150]);
  const afterTime = caseRent * (1 + timePct / 100);
  const unit = afterTime * region * individual;
  const monthlyManwon = (unit * area) / 10_000;
  return {
    id: `calc-${seed}`,
    kind: "lease",
    title: "임대사례비교법으로 대상 부동산의 월 임대료를 구하시오. (연습용 수치)",
    givens: [
      { label: "임대사례 단가", value: `${fmt(caseRent)}원/㎡·월` },
      { label: "시점수정", value: `${timePct > 0 ? "+" : ""}${timePct}%` },
      { label: "지역요인 비교치", value: String(region) },
      { label: "개별요인 비교치", value: String(individual) },
      { label: "대상 면적", value: `${area}㎡` },
    ],
    steps: [
      {
        label: "시점수정 후 단가",
        formula: `${fmt(caseRent)} × (1 ${timePct >= 0 ? "+" : "-"} ${Math.abs(timePct)}/100)`,
        expected: Math.round(afterTime),
        unit: "원/㎡",
      },
      {
        label: "지역·개별요인 적용 후 임대료 단가",
        formula: `${fmt(afterTime)} × ${region} × ${individual}`,
        expected: Math.round(unit),
        unit: "원/㎡",
      },
      {
        label: "월 임대료",
        formula: `${fmt(unit)}원/㎡ × ${area}㎡ ÷ 10,000`,
        expected: Math.round(monthlyManwon),
        unit: "만원",
      },
    ],
    note: "임대료는 보증금·관리비 등 임대차 조건을 통일한 실질임대료 기준으로 비교해야 한다.",
  };
}

function residualProblem(rand: () => number, seed: number): CalcProblem {
  const noi = pick(rand, [12_000, 18_000, 24_000, 30_000]); // 만원/년 전체
  const buildingValue = pick(rand, [80_000, 120_000, 160_000, 200_000]); // 만원
  const buildingRate = pick(rand, [6, 7, 8, 9]); // 건물 환원이율 %
  const landRate = pick(rand, [4, 4.5, 5, 5.5]); // 토지 환원이율 %
  const buildingIncome = buildingValue * (buildingRate / 100);
  const landIncome = noi - buildingIncome;
  const landValue = landIncome / (landRate / 100);
  return {
    id: `calc-${seed}`,
    kind: "residual",
    title: "토지잔여법으로 토지가격을 구하시오. (연습용 수치, 연 단위)",
    givens: [
      { label: "부동산 전체 순수익(NOI)", value: `${fmt(noi)}만원/년` },
      { label: "건물 가격", value: `${fmt(buildingValue)}만원` },
      { label: "건물 환원이율", value: `${buildingRate}%` },
      { label: "토지 환원이율", value: `${landRate}%` },
    ],
    steps: [
      {
        label: "건물 귀속 순수익",
        formula: `${fmt(buildingValue)} × ${buildingRate}/100`,
        expected: Math.round(buildingIncome),
        unit: "만원",
      },
      {
        label: "토지 귀속 순수익(잔여)",
        formula: `${fmt(noi)} - ${fmt(buildingIncome)}`,
        expected: Math.round(landIncome),
        unit: "만원",
      },
      {
        label: "토지가격",
        formula: `${fmt(landIncome)} ÷ (${landRate}/100)`,
        expected: Math.round(landValue),
        unit: "만원",
      },
    ],
    note: "토지잔여법은 전체 순수익에서 건물 귀속분을 빼고 남은 토지 귀속 순수익을 토지 환원이율로 환원한다. 건물 가격 산정의 정확도가 결과를 좌우한다.",
  };
}

function developmentProblem(rand: () => number, seed: number): CalcProblem {
  const sales = pick(rand, [300_000, 450_000, 600_000, 900_000]); // 분양수입 만원
  const costRatio = pick(rand, [55, 60, 65, 70]); // 공사비 등 비율 %
  const profitRatio = pick(rand, [10, 12, 15]); // 분양수입 대비 이윤 %
  const costs = sales * (costRatio / 100);
  const profit = sales * (profitRatio / 100);
  const landValue = sales - costs - profit;
  return {
    id: `calc-${seed}`,
    kind: "development",
    title: "개발법으로 개발 대상 토지의 가격을 구하시오. (연습용 수치, 할인 생략)",
    givens: [
      { label: "분양수입 총액", value: `${fmt(sales)}만원` },
      { label: "공사비·부대비용(분양수입 대비)", value: `${costRatio}%` },
      { label: "개발이윤(분양수입 대비)", value: `${profitRatio}%` },
    ],
    steps: [
      {
        label: "공사비·부대비용",
        formula: `${fmt(sales)} × ${costRatio}/100`,
        expected: Math.round(costs),
        unit: "만원",
      },
      {
        label: "개발이윤",
        formula: `${fmt(sales)} × ${profitRatio}/100`,
        expected: Math.round(profit),
        unit: "만원",
      },
      {
        label: "토지가격",
        formula: `${fmt(sales)} - ${fmt(costs)} - ${fmt(profit)}`,
        expected: Math.round(landValue),
        unit: "만원",
      },
    ],
    note: "개발법은 분양수입에서 공사비·부대비용과 개발이윤을 차감해 토지가격을 구한다. 실무에서는 사업기간에 따른 할인(현가화)이 필요하다.",
  };
}

function inventoryProblem(rand: () => number, seed: number): CalcProblem {
  const qty1 = pick(rand, [100, 200, 300]);
  const price1 = pick(rand, [1000, 1200, 1500]);
  const qty2 = pick(rand, [100, 200, 400]);
  const price2 = pick(rand, [1400, 1600, 1800]);
  const sold = pick(rand, [150, 250, 350]);
  const totalCost = qty1 * price1 + qty2 * price2;
  const avg = totalCost / (qty1 + qty2);
  const cogs = avg * sold;
  const ending = totalCost - cogs;
  return {
    id: `calc-${seed}`, kind: "inventory",
    title: "이동평균법(총평균)으로 매출원가와 기말재고를 구하시오. (연습용 수치)",
    givens: [
      { label: "기초재고", value: `${qty1}개 × ${fmt(price1)}원` },
      { label: "당기매입", value: `${qty2}개 × ${fmt(price2)}원` },
      { label: "당기판매", value: `${sold}개` },
    ],
    steps: [
      { label: "판매가능액", formula: `${qty1}×${fmt(price1)} + ${qty2}×${fmt(price2)}`, expected: Math.round(totalCost), unit: "원" },
      { label: "평균단가", formula: `${fmt(totalCost)} ÷ ${qty1 + qty2}`, expected: Math.round(avg * 10) / 10, unit: "원" },
      { label: "매출원가", formula: `${Math.round(avg * 10) / 10} × ${sold}`, expected: Math.round(cogs), unit: "원" },
      { label: "기말재고", formula: `${fmt(totalCost)} - ${fmt(cogs)}`, expected: Math.round(ending), unit: "원" },
    ],
    note: "총평균법은 판매가능액을 판매가능수량으로 나눈 평균단가를 매출원가와 기말재고에 똑같이 적용한다.",
  };
}

function bondProblem(rand: () => number, seed: number): CalcProblem {
  const face = pick(rand, [100000, 500000, 1000000]);
  const couponRate = pick(rand, [3, 4, 5]);
  const marketRate = pick(rand, [5, 6, 8]);
  const years = pick(rand, [2, 3]);
  const coupon = face * couponRate / 100;
  const r = marketRate / 100;
  const pvCoupon = coupon * (1 - Math.pow(1 + r, -years)) / r;
  const pvFace = face / Math.pow(1 + r, years);
  const price = pvCoupon + pvFace;
  return {
    id: `calc-${seed}`, kind: "bond",
    title: "사채 발행가액(현재가치)을 구하시오. (연습용 수치, 연 1회 이자)",
    givens: [
      { label: "액면금액", value: `${fmt(face)}원` },
      { label: "표시이자율", value: `${couponRate}%` },
      { label: "시장이자율(유효이자율)", value: `${marketRate}%` },
      { label: "만기", value: `${years}년` },
    ],
    steps: [
      { label: "연간 표시이자", formula: `${fmt(face)} × ${couponRate}/100`, expected: Math.round(coupon), unit: "원" },
      { label: "이자 현재가치", formula: `${fmt(coupon)} × 연금현가계수(${marketRate}%, ${years}년)`, expected: Math.round(pvCoupon), unit: "원" },
      { label: "액면 현재가치", formula: `${fmt(face)} ÷ (1+${r})^${years}`, expected: Math.round(pvFace), unit: "원" },
      { label: "발행가액", formula: `${fmt(pvCoupon)} + ${fmt(pvFace)}`, expected: Math.round(price), unit: "원" },
    ],
    note: "표시이자율이 시장이자율보다 낮으면 할인발행되며, 발행가액은 이자와 액면의 현재가치 합계다.",
  };
}

function multiplierProblem(rand: () => number, seed: number): CalcProblem {
  const mpc = pick(rand, [0.6, 0.75, 0.8, 0.9]);
  const gov = pick(rand, [100, 200, 500]);
  const tax = pick(rand, [100, 200]);
  const mult = 1 / (1 - mpc);
  const dY = gov * mult;
  const taxMult = -mpc / (1 - mpc);
  const dYtax = tax * taxMult;
  return {
    id: `calc-${seed}`, kind: "multiplier",
    title: "정부지출 승수와 조세 승수로 국민소득 변화를 구하시오. (연습용 수치, 단위 억원)",
    givens: [
      { label: "한계소비성향", value: String(mpc) },
      { label: "정부지출 증가", value: `${gov}억원` },
      { label: "조세 증가", value: `${tax}억원` },
    ],
    steps: [
      { label: "정부지출 승수", formula: `1 ÷ (1 - ${mpc})`, expected: Math.round(mult * 100) / 100, unit: "배" },
      { label: "정부지출로 인한 소득 증가", formula: `${gov} × ${Math.round(mult * 100) / 100}`, expected: Math.round(dY), unit: "억원" },
      { label: "조세 승수", formula: `-${mpc} ÷ (1 - ${mpc})`, expected: Math.round(taxMult * 100) / 100, unit: "배" },
      { label: "조세로 인한 소득 변화", formula: `${tax} × ${Math.round(taxMult * 100) / 100}`, expected: Math.round(dYtax), unit: "억원" },
    ],
    note: "조세 승수의 절댓값은 정부지출 승수보다 작다. 균형예산 승수는 1이다.",
  };
}

function elasticityProblem(rand: () => number, seed: number): CalcProblem {
  const p1 = pick(rand, [1000, 2000, 5000]);
  const q1 = pick(rand, [100, 200, 400]);
  const pPct = pick(rand, [10, 20, 25]);
  const qPct = pick(rand, [15, 30, 40]);
  const p2 = p1 * (1 + pPct / 100);
  const q2 = q1 * (1 - qPct / 100);
  const elasticity = qPct / pPct;
  const revenue1 = p1 * q1;
  const revenue2 = p2 * q2;
  return {
    id: `calc-${seed}`, kind: "elasticity",
    title: "수요의 가격탄력성과 총수입 변화를 구하시오. (연습용 수치)",
    givens: [
      { label: "기존 가격·수요량", value: `${fmt(p1)}원 · ${q1}개` },
      { label: "가격 변화율", value: `+${pPct}%` },
      { label: "수요량 변화율", value: `-${qPct}%` },
    ],
    steps: [
      { label: "새 가격", formula: `${fmt(p1)} × (1 + ${pPct}/100)`, expected: Math.round(p2), unit: "원" },
      { label: "새 수요량", formula: `${q1} × (1 - ${qPct}/100)`, expected: Math.round(q2), unit: "개" },
      { label: "가격탄력성(절댓값)", formula: `${qPct} ÷ ${pPct}`, expected: Math.round(elasticity * 100) / 100, unit: "" },
      { label: "총수입 변화", formula: `${fmt(revenue2)} - ${fmt(revenue1)}`, expected: Math.round(revenue2 - revenue1), unit: "원" },
    ],
    note: "탄력성이 1보다 크면 가격 인상 시 총수입이 감소한다.",
  };
}

const BUILDERS: Record<CalcKind, (rand: () => number, seed: number) => CalcProblem> = {
  comparison: comparisonProblem,
  official: officialProblem,
  income: incomeProblem,
  cost: costProblem,
  dcf: dcfProblem,
  lease: leaseProblem,
  residual: residualProblem,
  development: developmentProblem,
  inventory: inventoryProblem,
  bond: bondProblem,
  multiplier: multiplierProblem,
  elasticity: elasticityProblem,
};

export function generateCalcProblem(kind: CalcKind | "random", seed: number): CalcProblem {
  const rand = rng(seed);
  const kinds = Object.keys(BUILDERS) as CalcKind[];
  const chosen = kind === "random" ? kinds[Math.floor(rand() * kinds.length) % kinds.length] : kind;
  return BUILDERS[chosen](rand, seed);
}

/** "1,234만원" "1234.5" 같은 입력을 숫자로. 못 읽으면 null */
export function parseCalcInput(raw: string): number | null {
  // 배치 76: "3.5억", "35000만", "3억5000만" 단위 표기도 읽는다.
  const cleaned = raw.replace(/[,\s]/g, "").replace(/(원\/㎡|원|㎡|%)$/g, "");
  if (!cleaned) return null;
  // 단계 기대값 단위가 만원 기준이라 억은 만원으로 환산하고 만은 숫자만 취한다.
  const unit = cleaned.match(/^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)만(?:원)?)?$/);
  if (unit && (unit[1] || unit[2])) {
    return (unit[1] ? Number(unit[1]) * 10_000 : 0) + (unit[2] ? Number(unit[2]) : 0);
  }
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
