/**
 * 공개 자료 팩 (배치 28, 2026-12-21 확인).
 *
 * 넣는 것: 법령 조문 원문(저작권법 제7조상 보호 대상이 아님), 시행령의
 * 시험 제도 규정, 한국산업인력공단(Q-Net) 공식 안내의 사실 정보(과목·
 * 문항 수·일정·영어 기준점수), 그리고 그 조문을 근거로 직접 작성한
 * 연습 문제·논술 문항·암기 카드.
 * 넣지 않는 것: 학원 교재·해설, 기출문제와 그 해설의 복제. 기출은
 * Q-Net 자료실에서 본인이 내려받아 직접 입력하는 흐름을 유지한다.
 * 출처와 확인일은 docs/PUBLIC_DATA.md에 기록한다.
 */
import type { AppState, Card, EssayQuestion, Question, Statute } from "./types.ts";

export const PUBLIC_DATA_CHECKED_AT = "2026-12-21";

export interface PublicSource {
  title: string;
  publisher: string;
  url: string;
  checkedAt: string;
  note: string;
}

export const PUBLIC_SOURCES: PublicSource[] = [
  {
    title: "감정평가 및 감정평가사에 관한 법률",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/%EB%B2%95%EB%A0%B9/%EA%B0%90%EC%A0%95%ED%8F%89%EA%B0%80%EB%B0%8F%EA%B0%90%EC%A0%95%ED%8F%89%EA%B0%80%EC%82%AC%EC%97%90%EA%B4%80%ED%95%9C%EB%B2%95%EB%A5%A0",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "시행 2023. 8. 10. 법률 제19403호. 제1조·제2조 제2호 원문.",
  },
  {
    title: "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률(토지보상법)",
    publisher: "국가법령정보센터(법제처)",
    url: "https://law.go.kr/%EB%B2%95%EB%A0%B9/%ED%86%A0%EC%A7%80%EB%B3%B4%EC%83%81%EB%B2%95",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "시행 2024. 4. 25. 법률 제19765호. 제1조·제70조 제1·2항 원문.",
  },
  {
    title: "감정평가에 관한 규칙",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/LSW/lsPdfPrint.do?ancYnChk=0&bylChaChk=N&efGubun=Y&efYd=20230914&joAllCheck=Y&joEfOutPutYn=on&lsiSeq=254883&mokChaChk=N",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "시행 2023. 9. 14. 국토교통부령 제1253호. 제1조·제11조·제12조 제1·2항 원문.",
  },
  {
    title: "국토의 계획 및 이용에 관한 법률 제36조(용도지역의 지정)",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1024962973&chrClsCd&ancYnChk",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "제36조 제1·2항 원문.",
  },
  {
    title: "대한민국헌법 제23조",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/LSW/lsLinkProc.do?efYd=20250525&joNo=002300&lsClsCd=L&lsNm=%EB%8C%80%ED%95%9C%EB%AF%BC%EA%B5%AD%ED%97%8C%EB%B2%95&mode=11",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "제23조 제1~3항 원문.",
  },
  {
    title: "감정평가사 자격상세정보(시험과목·합격기준)",
    publisher: "Q-Net(한국산업인력공단)",
    url: "https://www.q-net.or.kr/crf005.do?id=crf00503&gSite=L&gId=60&gbnn=gbnSubtab1",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "과목·문항·시간·영어 기준점수는 시행령 별표 1·2와 2026년 시행계획 공고로 교차 확인. 응시 연도 공고 재확인 필요.",
  },
  {
    title: "감정평가사 기출문제 내려받기 목록",
    publisher: "Q-Net(한국산업인력공단)",
    url: "https://www.q-net.or.kr/cst003.do?id=cst00309&gSite=L&gId=60",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "기출은 여기서 본인이 내려받아 입력한다. 앱에 기출 원문을 복제하지 않는다.",
  },
];

/** 법령 조문 원문 팩. checkedAt은 확인일이며 개정 시 원문 재대조가 필요하다. */
export function publicStatutes(): Statute[] {
  const checkedAt = PUBLIC_DATA_CHECKED_AT;
  const lawGoKr = "https://www.law.go.kr";
  return [
    {
      id: "public-statute-appraisal-act-1",
      lawName: "감정평가 및 감정평가사에 관한 법률",
      article: "제1조(목적)",
      body: "이 법은 감정평가 및 감정평가사에 관한 제도를 확립하여 공정한 감정평가를 도모함으로써 국민의 재산권을 보호하고 국가경제 발전에 기여함을 목적으로 한다.",
      promulgatedAt: "2023-05-09",
      effectiveAt: "2023-08-10",
      revisedAt: "2023-05-09",
      sourceUrl: PUBLIC_SOURCES[0].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-appraisal-act-2",
      lawName: "감정평가 및 감정평가사에 관한 법률",
      article: "제2조(정의) 제2호",
      body: "“감정평가”란 토지등의 경제적 가치를 판정하여 그 결과를 가액(價額)으로 표시하는 것을 말한다.",
      promulgatedAt: "2023-05-09",
      effectiveAt: "2023-08-10",
      revisedAt: "",
      sourceUrl: PUBLIC_SOURCES[0].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-price-act-1",
      lawName: "부동산 가격공시에 관한 법률",
      article: "제1조(목적)",
      body: "이 법은 부동산의 적정가격(適正價格) 공시에 관한 기본적인 사항과 부동산 시장ㆍ동향의 조사ㆍ관리에 필요한 사항을 규정함으로써 부동산의 적정한 가격형성과 각종 조세ㆍ부담금 등의 형평성을 도모하고 국민경제의 발전에 이바지함을 목적으로 한다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "",
      sourceUrl: lawGoKr,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-land-comp-1",
      lawName: "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률",
      article: "제1조(목적)",
      body: "이 법은 공익사업에 필요한 토지 등을 협의 또는 수용에 의하여 취득하거나 사용함에 따른 손실의 보상에 관한 사항을 규정함으로써 공익사업의 효율적인 수행을 통하여 공공복리의 증진과 재산권의 적정한 보호를 도모하는 것을 목적으로 한다.",
      promulgatedAt: "2023-10-24",
      effectiveAt: "2024-04-25",
      revisedAt: "2011-08-04",
      sourceUrl: PUBLIC_SOURCES[1].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-land-comp-70",
      lawName: "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률",
      article: "제70조(취득하는 토지의 보상) 제1·2항",
      body: "① 협의나 재결에 의하여 취득하는 토지에 대하여는 「부동산 가격공시에 관한 법률」에 따른 공시지가를 기준으로 하여 보상하되, 그 공시기준일부터 가격시점까지의 관계 법령에 따른 그 토지의 이용계획, 해당 공익사업으로 인한 지가의 영향을 받지 아니하는 지역의 대통령령으로 정하는 지가변동률, 생산자물가상승률(「한국은행법」 제86조에 따라 한국은행이 조사ㆍ발표하는 생산자물가지수에 따라 산정된 비율을 말한다)과 그 밖에 그 토지의 위치ㆍ형상ㆍ환경ㆍ이용상황 등을 고려하여 평가한 적정가격으로 보상하여야 한다.\n② 토지에 대한 보상액은 가격시점에서의 현실적인 이용상황과 일반적인 이용방법에 의한 객관적 상황을 고려하여 산정하되, 일시적인 이용상황과 토지소유자나 관계인이 갖는 주관적 가치 및 특별한 용도에 사용할 것을 전제로 한 경우 등은 고려하지 아니한다.",
      promulgatedAt: "2023-10-24",
      effectiveAt: "2024-04-25",
      revisedAt: "2016-01-19",
      sourceUrl: PUBLIC_SOURCES[1].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-constitution-23",
      lawName: "대한민국헌법",
      article: "제23조",
      body: "①모든 국민의 재산권은 보장된다. 그 내용과 한계는 법률로 정한다.\n②재산권의 행사는 공공복리에 적합하도록 하여야 한다.\n③공공필요에 의한 재산권의 수용ㆍ사용 또는 제한 및 그에 대한 보상은 법률로써 하되, 정당한 보상을 지급하여야 한다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "",
      sourceUrl: PUBLIC_SOURCES[4].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-civil-133",
      lawName: "민법",
      article: "제133조(추인의 효력)",
      body: "추인은 다른 의사표시가 없는 때에는 계약시에 소급하여 그 효력이 생긴다. 그러나 제삼자의 권리를 해하지 못한다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "",
      sourceUrl: lawGoKr,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-land-plan-36",
      lawName: "국토의 계획 및 이용에 관한 법률",
      article: "제36조(용도지역의 지정)",
      body: "① 국토교통부장관, 시ㆍ도지사 또는 대도시 시장은 다음 각 호의 어느 하나에 해당하는 용도지역의 지정 또는 변경을 도시ㆍ군관리계획으로 결정한다.\n1. 도시지역: 주거지역·상업지역·공업지역·녹지지역으로 구분하여 지정한다.\n2. 관리지역: 보전관리지역·생산관리지역·계획관리지역으로 구분하여 지정한다.\n3. 농림지역\n4. 자연환경보전지역\n② 국토교통부장관, 시ㆍ도지사 또는 대도시 시장은 대통령령으로 정하는 바에 따라 제1항 각 호 및 같은 항 각 호 각 목의 용도지역을 도시ㆍ군관리계획결정으로 다시 세분하여 지정하거나 변경할 수 있다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "2009-02-06",
      sourceUrl: PUBLIC_SOURCES[3].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-1",
      lawName: "감정평가에 관한 규칙",
      article: "제1조(목적)",
      body: "이 규칙은 「감정평가 및 감정평가사에 관한 법률」 제3조제3항에 따라 감정평가법인등이 감정평가를 할 때 준수해야 할 원칙과 기준을 규정함을 목적으로 한다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-11",
      lawName: "감정평가에 관한 규칙",
      article: "제11조(감정평가방식)",
      body: "감정평가법인등은 다음 각 호의 감정평가방식에 따라 감정평가를 한다.\n1. 원가방식: 원가법 및 적산법 등 비용성의 원리에 기초한 감정평가방식\n2. 비교방식: 거래사례비교법, 임대사례비교법 등 시장성의 원리에 기초한 감정평가방식 및 공시지가기준법\n3. 수익방식: 수익환원법 및 수익분석법 등 수익성의 원리에 기초한 감정평가방식",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-12",
      lawName: "감정평가에 관한 규칙",
      article: "제12조(감정평가방법의 적용 및 시산가액 조정) 제1·2항",
      body: "① 감정평가법인등은 제14조부터 제26조까지의 규정에서 대상물건별로 정한 감정평가방법(이하 “주된 방법”이라 한다)을 적용하여 감정평가해야 한다. 다만, 주된 방법을 적용하는 것이 곤란하거나 부적절한 경우에는 다른 감정평가방법을 적용할 수 있다.\n② 감정평가법인등은 대상물건의 감정평가액을 결정하기 위하여 제1항에 따라 어느 하나의 감정평가방법을 적용하여 산정(算定)한 가액[이하 “시산가액(試算價額)”이라 한다]을 제11조 각 호의 감정평가방식 중 다른 감정평가방식에 속하는 하나 이상의 감정평가방법(이 경우 공시지가기준법과 그 밖의 비교방식에 속한 감정평가방법은 서로 다른 감정평가방식에 속한 것으로 본다)으로 산출한 시산가액과 비교하여 합리성을 검토해야 한다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-decree-9-english",
      lawName: "감정평가 및 감정평가사에 관한 법률 시행령",
      article: "제9조(시험과목 및 방법) 제4항",
      body: "제1항에 따른 제1차 시험의 과목 중 영어 과목은 제1차 시험 응시원서 접수마감일부터 역산(逆算)하여 5년이 되는 해의 1월 1일 이후에 실시된 다른 시험기관의 시험(이하 “영어시험”이라 한다)에서 취득한 성적(제1차 시험의 시험일 전까지 발표되는 성적으로서 제11조에 따른 공고에서 정하는 방법에 따라 확인된 성적으로 한정한다)으로 시험을 대체한다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "2024-08-20",
      sourceUrl: lawGoKr,
      checkedAt,
      needsCheck: false,
    },
    {
      id: "public-statute-decree-10",
      lawName: "감정평가 및 감정평가사에 관한 법률 시행령",
      article: "제10조(합격기준)",
      body: "① 제1차 시험 과목 중 영어과목을 제외한 나머지 시험과목의 합격기준은 과목당 100점을 만점으로 하여 모든 과목 40점 이상, 전 과목 평균 60점 이상의 득점으로 한다.\n② 국토교통부장관은 감정평가사의 수급 상황 등을 고려하여 제2차 시험의 최소합격인원을 정할 수 있다. 이 경우 감정평가관리ㆍ징계위원회의 심의를 거쳐야 한다.\n③ 제2차 시험과목의 합격기준은 과목당 100점을 만점으로 하여 모든 과목 40점 이상, 전 과목 평균 60점 이상의 득점으로 한다. 다만, 모든 과목 40점 이상, 전 과목 평균 60점 이상을 득점한 사람의 수가 제2항에 따른 최소합격인원에 미달하는 경우에는 모든 과목 40점 이상을 득점한 사람 중에서 전 과목 평균점수가 높은 순으로 최소합격인원의 범위에서 합격자를 결정한다.\n④ 제3항 단서에 따라 합격자를 결정하는 경우 동점자로 인하여 최소합격인원을 초과하는 경우에는 그 동점자 모두를 합격자로 결정한다. 이 경우 동점자의 점수는 소수점 이하 둘째자리까지만 계산하며, 반올림은 하지 아니한다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "2022-01-21",
      sourceUrl: lawGoKr,
      checkedAt,
      needsCheck: false,
    },
  ];
}

/** 영어 대체 기준점수(시행령 별표 2). 응시 연도 공고로 재확인 필요. */
export const ENGLISH_PRESETS: { test: string; target: number }[] = [
  { test: "TOEIC", target: 700 },
  { test: "TEPS", target: 340 },
  { test: "G-TELP Level 2", target: 65 },
  { test: "TOEFL iBT", target: 71 },
  { test: "TOEFL PBT", target: 530 },
  { test: "FLEX", target: 625 },
  { test: "TOSEL Advanced", target: 640 },
  { test: "IELTS", target: 4.5 },
];

/** 공식 안내 사실 정보 암기 카드. 뒷면에 출처·확인일을 남긴다. */
export function publicCards(today: string): Card[] {
  const src = ` (출처: Q-Net·시행령 별표 1·2, ${PUBLIC_DATA_CHECKED_AT} 확인, 응시 연도 공고 재확인)`;
  const rows: [string, string][] = [
    ["1차 시험 과목·문항·시간은?", `민법(총칙·물권)·경제학원론·부동산학원론(1교시 120분), 감정평가관계법규·회계학(2교시 80분). 과목당 40문항 객관식 5지선다, 영어는 공인어학성적 대체.${src}`],
    ["2차 시험 과목·문항·시간은?", `감정평가실무·감정평가이론·감정평가 및 보상법규. 과목당 4문항 논술형(기입형 병행 가능), 교시당 100분 총 300분.${src}`],
    ["합격기준(1차·2차)은?", `과목당 100점 만점, 모든 과목 40점 이상 + 전 과목 평균 60점 이상. 2차는 기준 충족자가 최소합격인원에 미달하면 과락 없는 사람 중 평균점수 순으로 채운다(시행령 제10조).${src}`],
    ["영어 대체 기준점수는?", `TOEIC 700, TEPS 340, G-TELP Level 2 65, TOEFL iBT 71·PBT 530, FLEX 625, TOSEL Advanced 640, IELTS 4.5 이상(시행령 별표 2).${src}`],
    ["영어 성적 인정기간과 주의점은?", `접수마감일에서 역산해 5년이 되는 해 1월 1일 이후 실시 시험 성적, 1차 시험일 전까지 발표분. 시행기관 유효기간(보통 2년)이 끝나기 전에 Q-Net 사전등록으로 진위 확인을 받아야 한다(시행령 제9조 제4항).${src}`],
    ["감정평가관계법규 출제 법령은?", `국토계획법, 건축법, 공간정보법 중 지적 규정, 국유재산법, 도시정비법, 부동산등기법, 감정평가법, 부동산공시법, 동산·채권담보법(시행령 별표 1).${src}`],
    ["2차 감정평가 및 보상법규 범위는?", `감정평가법, 토지보상법, 부동산공시법.${src}`],
    ["민법·회계학 출제 범위는?", `민법은 총칙·물권 규정, 회계학은 한국채택국제회계기준(K-IFRS) 적용 출제(시행령 별표 1).${src}`],
    ["2027년 제38회 일정(사전공고)은?", `1차 접수 2027-02-01~02-05, 1차 시험 04-03, 1차 발표 05-06, 2차 접수 05-17~05-21, 2차 시험 07-03, 최종 발표 10-27. 사전 재공고 기준이라 최종 시행계획 공고 재확인 필요.${src}`],
    ["기출문제는 어디서 받나?", `Q-Net 감정평가사 자료실 기출문제 내려받기에서 본인이 받아 입력한다. 앱에는 기출·학원 해설을 복제하지 않는다.${src}`],
  ];
  return rows.map(([front, back], i) => ({
    id: `public-card-${i + 1}`,
    front,
    back,
    kind: "시험 제도",
    intervalDays: 1,
    dueDate: today,
    reviews: 0,
    createdAt: new Date().toISOString(),
  }));
}

/** 조문 원문을 근거로 직접 작성한 연습 문제(기출 아님). */
export function publicQuestions(): Question[] {
  const now = new Date().toISOString();
  return [
    {
      id: "public-q-land-comp-70",
      subject: "감정평가관계법규",
      stem: "[연습용] 토지보상법 제70조 제1항이 취득하는 토지의 보상 기준으로 정한 것은?",
      choices: [
        "거래사례 가격을 기준으로 한 시가",
        "공시지가를 기준으로 하되 지가변동률 등을 고려해 평가한 적정가격",
        "재조달원가에서 감가수정한 가액",
        "수익환원법에 의한 가액",
        "표준지공시지가 그 자체",
      ],
      answerIndex: 1,
      explanation: "토지보상법 제70조 제1항: 공시지가를 기준으로 하되 공시기준일부터 가격시점까지의 이용계획, 지가변동률, 생산자물가상승률, 위치·형상·환경·이용상황 등을 고려하여 평가한 적정가격으로 보상한다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "토지보상법",
    },
    {
      id: "public-q-rule-11",
      subject: "감정평가관계법규",
      stem: "[연습용] 감정평가에 관한 규칙 제11조가 정한 감정평가방식의 연결로 옳은 것은?",
      choices: [
        "원가방식 — 시장성의 원리",
        "비교방식 — 비용성의 원리",
        "수익방식 — 수익성의 원리",
        "비교방식 — 수익성의 원리",
        "원가방식 — 수익성의 원리",
      ],
      answerIndex: 2,
      explanation: "규칙 제11조: 원가방식은 비용성, 비교방식은 시장성, 수익방식은 수익성의 원리에 기초한다. 공시지가기준법은 비교방식에 속한다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "감정평가에 관한 규칙",
    },
    {
      id: "public-q-decree-10",
      subject: "감정평가관계법규",
      stem: "[연습용] 감정평가법 시행령 제10조 제3항 단서에 따라 2차 합격자를 추가로 결정하는 경우는?",
      choices: [
        "응시자가 최소합격인원보다 적을 때",
        "모든 과목 40점·평균 60점 이상 득점자가 최소합격인원에 미달할 때",
        "동점자가 발생한 때",
        "1차 합격자가 부족할 때",
        "영어 성적이 부족한 사람이 많을 때",
      ],
      answerIndex: 1,
      explanation: "시행령 제10조 제3항 단서: 기준 충족자가 최소합격인원에 미달하면 모든 과목 40점 이상 득점자 중 전 과목 평균점수가 높은 순으로 최소합격인원 범위에서 결정한다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "시험 제도",
    },
    {
      id: "public-q-constitution-23",
      subject: "감정평가관계법규",
      stem: "[연습용] 헌법 제23조 제3항이 재산권 수용·사용·제한에 대해 요구하는 것은?",
      choices: [
        "공공복리에 적합한 행사",
        "법률로써 하되 정당한 보상 지급",
        "내용과 한계를 법률로 정함",
        "재산권의 보장",
        "보상 없는 제한 허용",
      ],
      answerIndex: 1,
      explanation: "헌법 제23조 제3항: 공공필요에 의한 재산권의 수용·사용 또는 제한 및 그에 대한 보상은 법률로써 하되, 정당한 보상을 지급하여야 한다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "헌법",
    },
  ];
}

/** 규칙 조문을 근거로 직접 작성한 2차 연습 문항(기출 아님). */
export function publicEssays(): EssayQuestion[] {
  return [
    {
      id: "public-essay-rule-12",
      subject: "감정평가이론",
      title: "[연습] 시산가액 조정과 합리성 검토",
      prompt:
        "감정평가에 관한 규칙 제11조·제12조를 근거로, 주된 방법의 적용과 다른 방식 시산가액과의 비교·합리성 검토, 시산가액 조정이 필요한 경우를 논하시오. (직접 작성한 연습 문항)",
      rubric: [
        {
          id: "r1",
          name: "3방식과 원리(규칙 제11조)",
          maxScore: 5,
          axis: "law",
          keywords: ["원가방식", "비교방식", "수익방식", "비용성", "시장성", "수익성"],
          legalBasis: "감정평가에 관한 규칙 제11조",
        },
        {
          id: "r2",
          name: "주된 방법 적용과 예외(제12조 제1항)",
          maxScore: 10,
          axis: "law",
          keywords: ["주된 방법", "곤란", "부적절"],
          legalBasis: "감정평가에 관한 규칙 제12조 제1항",
        },
        {
          id: "r3",
          name: "다른 방식 시산가액 비교와 합리성 검토(제12조 제2항)",
          maxScore: 10,
          axis: "law",
          keywords: ["시산가액", "합리성", "공시지가기준법"],
          legalBasis: "감정평가에 관한 규칙 제12조 제2항",
        },
        {
          id: "r4",
          name: "쟁점 구성과 결론",
          maxScore: 5,
          axis: "ai",
          keywords: ["서론", "결론"],
        },
      ],
      source: "sample",
      createdAt: new Date().toISOString(),
    },
  ];
}

export interface PublicPackResult {
  state: AppState;
  addedStatutes: number;
  updatedStatutes: number;
  addedCards: number;
  addedQuestions: number;
  addedEssays: number;
}

/**
 * 공개 자료 팩을 기존 데이터에 병합한다. 사용자 데이터는 지우지 않는다.
 * - 조문: 같은 법령명+조문이 요약본(needsCheck)이면 원문으로 교체하고,
 *   사용자가 확인한 조문은 그대로 둔다. 없으면 추가한다.
 * - 카드: 앞면이 같으면 건너뛴다(복습 기록 보존).
 * - 문제·논술: id가 같으면 건너뛴다.
 * 두 번 실행해도 중복이 생기지 않는다.
 */
export function mergePublicPack(state: AppState, today: string): PublicPackResult {
  const statutes = [...state.statutes];
  let addedStatutes = 0;
  let updatedStatutes = 0;
  for (const pub of publicStatutes()) {
    const idx = statutes.findIndex(
      (s) => s.lawName === pub.lawName && s.article === pub.article,
    );
    if (idx === -1) {
      statutes.push(pub);
      addedStatutes += 1;
    } else if (statutes[idx].needsCheck || statutes[idx].body.includes("[요약")) {
      statutes[idx] = { ...pub, id: statutes[idx].id };
      updatedStatutes += 1;
    }
  }

  const cardFronts = new Set(state.cards.map((c) => c.front));
  const newCards = publicCards(today).filter((c) => !cardFronts.has(c.front));

  const questionIds = new Set(state.questions.map((q) => q.id));
  const newQuestions = publicQuestions().filter((q) => !questionIds.has(q.id));

  const essayIds = new Set(state.essays.map((e) => e.id));
  const newEssays = publicEssays().filter((e) => !essayIds.has(e.id));

  return {
    state: {
      ...state,
      statutes,
      cards: [...state.cards, ...newCards],
      questions: [...state.questions, ...newQuestions],
      essays: [...state.essays, ...newEssays],
    },
    addedStatutes,
    updatedStatutes,
    addedCards: newCards.length,
    addedQuestions: newQuestions.length,
    addedEssays: newEssays.length,
  };
}

/** 팩이 이미 다 들어갔는지(버튼 문구·안내용). */
export function publicPackStatus(state: AppState): {
  statutes: number;
  statutesTotal: number;
  cards: number;
  cardsTotal: number;
  complete: boolean;
} {
  const pubStatutes = publicStatutes();
  const haveStatutes = pubStatutes.filter((p) =>
    state.statutes.some(
      (s) => s.lawName === p.lawName && s.article === p.article && !s.needsCheck,
    ),
  ).length;
  const fronts = new Set(state.cards.map((c) => c.front));
  const pubCards = publicCards("2000-01-01");
  const haveCards = pubCards.filter((c) => fronts.has(c.front)).length;
  return {
    statutes: haveStatutes,
    statutesTotal: pubStatutes.length,
    cards: haveCards,
    cardsTotal: pubCards.length,
    complete: haveStatutes === pubStatutes.length && haveCards === pubCards.length,
  };
}
