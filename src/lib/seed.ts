import type { AppState } from "./types.ts";

/**
 * 샘플 데이터. 1차 문제는 기출이 아니라 직접 작성한 연습 문제이며,
 * 조문은 요약이라 원문 확인이 필요하다. 화면에도 그렇게 표시한다.
 */
export function seedState(today: string): AppState {
  const now = new Date().toISOString();
  return {
    version: 1,
    questions: [
      {
        id: "sample-q-minbeop",
        subject: "민법",
        stem: "[연습용 샘플] 대리권 없는 자가 본인의 이름으로 한 계약에 대해 본인이 추인한 경우의 효과로 옳은 것은?",
        choices: [
          "추인한 때부터 효력이 생긴다",
          "계약한 때로 소급하여 효력이 생긴다",
          "상대방이 철회한 뒤에도 추인할 수 있다",
          "추인은 상대방에게만 할 수 있다",
          "추인하면 무권대리인의 책임이 가중된다",
        ],
        answerIndex: 1,
        explanation:
          "민법 제133조: 추인은 다른 의사표시가 없으면 계약한 때에 소급하여 효력이 생긴다. (연습용 샘플 해설, 원문 확인 필요)",
        source: "sample",
        createdAt: now,
      },
      {
        id: "sample-q-econ",
        subject: "경제학원론",
        stem: "[연습용 샘플] 어떤 재화의 가격이 10% 오를 때 수요량이 20% 감소했다. 수요의 가격탄력성(절댓값)과 이 재화의 성격으로 옳은 것은?",
        choices: [
          "0.5, 비탄력적",
          "2, 탄력적",
          "2, 비탄력적",
          "0.5, 탄력적",
          "20, 탄력적",
        ],
        answerIndex: 1,
        explanation:
          "탄력성 = 수요량 변화율/가격 변화율 = 20/10 = 2로 1보다 커서 탄력적이다. (연습용 샘플)",
        source: "sample",
        createdAt: now,
      },
      {
        id: "sample-q-realestate",
        subject: "부동산학원론",
        stem: "[연습용 샘플] 부동산 투자에서 차입금을 활용해 자기자본수익률을 높이는 효과를 무엇이라 하는가?",
        choices: ["레버리지 효과", "포트폴리오 효과", "유동성 프리미엄", "위험 프리미엄", "기회비용"],
        answerIndex: 0,
        explanation:
          "타인자본을 이용해 자기자본수익률을 증대시키는 것이 레버리지(지렛대) 효과다. 단, 수익률이 차입비용보다 낮으면 역레버리지가 된다. (연습용 샘플)",
        source: "sample",
        createdAt: now,
      },
      {
        id: "sample-q-law",
        subject: "감정평가관계법규",
        stem: "[연습용 샘플] 국토의 계획 및 이용에 관한 법률상 용도지역의 구분에 해당하지 않는 것은?",
        choices: ["도시지역", "관리지역", "농림지역", "자연환경보전지역", "개발제한지역"],
        answerIndex: 4,
        explanation:
          "용도지역은 도시·관리·농림·자연환경보전지역으로 구분된다. 개발제한구역은 용도구역이다. (연습용 샘플, 원문 확인 필요)",
        source: "sample",
        createdAt: now,
      },
      {
        id: "sample-q-accounting",
        subject: "회계학",
        stem: "[연습용 샘플] 취득원가 1,000만 원, 잔존가치 100만 원, 내용연수 9년인 기계장치를 정액법으로 상각할 때 연간 감가상각비는?",
        choices: ["90만 원", "100만 원", "110만 원", "111만 원", "900만 원"],
        answerIndex: 1,
        explanation:
          "(1,000만 - 100만) / 9년 = 100만 원. (연습용 샘플)",
        source: "sample",
        createdAt: now,
      },
    ],
    attempts: [],
    wrongNotes: [],
    essays: [
      {
        id: "sample-essay-1",
        subject: "감정평가 및 보상법규",
        title: "[샘플] 공익사업 손실보상의 원칙",
        prompt:
          "공익사업을 위한 토지 등의 취득에 따른 손실보상의 원칙(정당보상, 시가보상 등)과 그 한계를 논하시오. (직접 작성한 연습 문항)",
        rubric: [
          {
            id: "r1",
            name: "정당보상 원칙과 헌법상 근거",
            maxScore: 10,
            axis: "law",
            keywords: ["정당보상", "헌법 제23조", "공공필요"],
            legalBasis: "헌법 제23조 제3항 (원문 확인 필요)",
          },
          {
            id: "r2",
            name: "시가보상·개발이익 배제",
            maxScore: 10,
            axis: "law",
            keywords: ["시가", "개발이익", "공시지가"],
            legalBasis: "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률 (조문 확인 필요)",
          },
          {
            id: "r3",
            name: "쟁점 도출과 목차 구성",
            maxScore: 5,
            axis: "ai",
            keywords: ["서론", "결론"],
          },
          {
            id: "r4",
            name: "한계와 개선 방향 서술",
            maxScore: 5,
            axis: "ai",
            keywords: ["한계", "생활보상"],
          },
        ],
        source: "sample",
        createdAt: now,
      },
      {
        id: "sample-essay-2",
        subject: "감정평가이론",
        title: "[샘플] 감정평가 3방식의 의의와 적용",
        prompt:
          "감정평가의 3방식(원가방식·비교방식·수익방식)의 의의와 각 방식이 적합한 대상물건, 시산가액 조정 시 유의점을 논하시오. (직접 작성한 연습 문항)",
        rubric: [
          { id: "r1", name: "3방식의 의의와 가격원칙", maxScore: 10, axis: "ai", keywords: ["원가방식", "비교방식", "수익방식"] },
          { id: "r2", name: "방식별 적용 대상과 한계", maxScore: 10, axis: "ai", keywords: ["재조달원가", "거래사례", "순수익"] },
          { id: "r3", name: "감정평가에 관한 규칙상 적용 근거", maxScore: 5, axis: "law", keywords: ["감정평가에 관한 규칙"], legalBasis: "감정평가에 관한 규칙 (조문 확인 필요)" },
          { id: "r4", name: "시산가액 조정과 결론", maxScore: 5, axis: "ai", keywords: ["시산가액", "조정", "결론"] },
        ],
        source: "sample",
        createdAt: now,
      },
      {
        id: "sample-essay-3",
        subject: "감정평가실무",
        title: "[샘플] 거래사례비교법의 절차와 보정",
        prompt:
          "토지 감정평가에서 거래사례비교법을 적용하는 절차를 사정보정·시점수정·지역요인·개별요인 비교를 중심으로 설명하고, 사례 선정 시 유의점을 논하시오. (직접 작성한 연습 문항)",
        rubric: [
          { id: "r1", name: "사례 선정과 사정보정", maxScore: 10, axis: "ai", keywords: ["거래사례", "사정보정", "정상적인 거래"] },
          { id: "r2", name: "시점수정·지역·개별요인 비교", maxScore: 10, axis: "ai", keywords: ["시점수정", "지역요인", "개별요인"] },
          { id: "r3", name: "관련 법령·규칙 근거", maxScore: 5, axis: "law", keywords: ["감정평가에 관한 규칙"], legalBasis: "감정평가에 관한 규칙 (조문 확인 필요)" },
          { id: "r4", name: "비준가격 도출과 검토", maxScore: 5, axis: "ai", keywords: ["비준가격", "결론"] },
        ],
        source: "sample",
        createdAt: now,
      },
    ],
    answers: [
      {
        id: "sample-answer-1",
        essayId: "sample-essay-1",
        text: [
          "Ⅰ. 서론\n공익사업으로 인한 재산권 침해는 공공필요가 있을 때 법률에 따라 가능하며, 그 대가로 정당보상이 지급되어야 한다. 헌법 제23조 제3항이 그 근거이다.",
          "Ⅱ. 보상 원칙\n보상은 원칙적으로 시가를 기준으로 하며, 해당 사업으로 인한 개발이익은 보상액에서 배제된다. 토지 보상은 공시지가를 기준으로 산정하되 시가와의 격차가 문제 된다.",
          "Ⅲ. 한계\n시가보상만으로는 이주·영업 손실 등 생활보상의 영역을 충분히 메우기 어렵다는 한계가 지적된다.",
          "Ⅳ. 결론\n정당보상의 취지를 살리려면 시가 반영의 정확성과 생활보상의 보완이 함께 논의되어야 한다.",
        ].join("\n\n"),
        createdAt: now,
      },
    ],
    cards: [
      {
        id: "sample-card-1",
        front: "과락 기준(1차)은 과목당 몇 점 미만인가?",
        back: "40점 미만이면 과락으로 본다. (응시 연도 공고로 확인 필요)",
        kind: "시험 제도",
        intervalDays: 1,
        dueDate: today,
        reviews: 0,
        createdAt: now,
      },
      {
        id: "sample-card-2",
        front: "수요의 가격탄력성 공식은?",
        back: "수요량 변화율 ÷ 가격 변화율. 1보다 크면 탄력적이다.",
        kind: "이론 키워드",
        intervalDays: 1,
        dueDate: today,
        reviews: 0,
        createdAt: now,
      },
    ],
    statutes: [
      {
        id: "sample-statute-1",
        lawName: "감정평가 및 감정평가사에 관한 법률",
        article: "제1조(목적)",
        body: "[요약·확인 필요] 감정평가와 감정평가사에 관한 사항을 정해 부동산 등의 적정한 가격 형성에 이바지함을 목적으로 한다는 취지. 원문은 국가법령정보에서 확인하세요.",
        promulgatedAt: "",
        effectiveAt: "",
        revisedAt: "",
        sourceUrl: "https://www.law.go.kr",
        checkedAt: "",
        needsCheck: true,
      },
      {
        id: "sample-statute-2",
        lawName: "부동산 가격공시에 관한 법률",
        article: "제1조(목적)",
        body: "[요약·확인 필요] 부동산의 적정한 가격 공시에 관한 기본적인 사항을 정한다는 취지. 원문 확인 필요.",
        promulgatedAt: "",
        effectiveAt: "",
        revisedAt: "",
        sourceUrl: "https://www.law.go.kr",
        checkedAt: "",
        needsCheck: true,
      },
      {
        id: "sample-statute-3",
        lawName: "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률",
        article: "제1조(목적)",
        body: "[요약·확인 필요] 공익사업에 필요한 토지 등의 협의·수용과 손실보상에 관한 사항을 정한다는 취지. 원문 확인 필요.",
        promulgatedAt: "",
        effectiveAt: "",
        revisedAt: "",
        sourceUrl: "https://www.law.go.kr",
        checkedAt: "",
        needsCheck: true,
      },
    ],
    usage: [],
    completions: {},
    mockExams: [],
    essayMocks: [],
    calcAttempts: [],
    clozeAttempts: [],
  };
}
