/**
 * 공개 자료 팩 (배치 28 도입, 배치 30에서 2026-12-22 재확인·확장).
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

export const PUBLIC_DATA_CHECKED_AT = "2026-12-22";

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
    note: "시행 2023. 8. 10. 법률 제19403호. 제1조·제2조 제2호·제3조 원문.",
  },
  {
    title: "공익사업을 위한 토지 등의 취득 및 보상에 관한 법률(토지보상법)",
    publisher: "국가법령정보센터(법제처)",
    url: "https://law.go.kr/%EB%B2%95%EB%A0%B9/%ED%86%A0%EC%A7%80%EB%B3%B4%EC%83%81%EB%B2%95",
    checkedAt: "2026-12-21",
    note: "시행 2024. 4. 25. 법률 제19765호. 제1조·제70조 제1·2항 원문.",
  },
  {
    title: "감정평가에 관한 규칙",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/LSW/lsPdfPrint.do?ancYnChk=0&bylChaChk=N&efGubun=Y&efYd=20230914&joAllCheck=Y&joEfOutPutYn=on&lsiSeq=254883&mokChaChk=N",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "시행 2023. 9. 14. 국토교통부령 제1253호. 제1·2·5·6·8·11·12·14조 원문.",
  },
  {
    title: "국토의 계획 및 이용에 관한 법률 제36조(용도지역의 지정)",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1024962973&chrClsCd&ancYnChk",
    checkedAt: "2026-12-21",
    note: "제36조 제1·2항 원문.",
  },
  {
    title: "대한민국헌법 제23조",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/LSW/lsLinkProc.do?efYd=20250525&joNo=002300&lsClsCd=L&lsNm=%EB%8C%80%ED%95%9C%EB%AF%BC%EA%B5%AD%ED%97%8C%EB%B2%95&mode=11",
    checkedAt: "2026-12-21",
    note: "제23조 제1~3항 원문.",
  },
  {
    title: "감정평가사 자격상세정보(시험과목·합격기준)",
    publisher: "Q-Net(한국산업인력공단)",
    url: "https://www.q-net.or.kr/crf005.do?id=crf00503&gSite=L&gId=60&gbnn=gbnSubtab1",
    checkedAt: "2026-12-21",
    note: "과목·문항·시간·영어 기준점수는 시행령 별표 1·2와 2026년 시행계획 공고로 교차 확인. 응시 연도 공고 재확인 필요.",
  },
  {
    title: "감정평가사 기출문제 내려받기 목록",
    publisher: "Q-Net(한국산업인력공단)",
    url: "https://www.q-net.or.kr/cst003.do?id=cst00309&gSite=L&gId=60",
    checkedAt: "2026-12-21",
    note: "기출은 여기서 본인이 내려받아 입력한다. 앱에 기출 원문을 복제하지 않는다.",
  },
  {
    title: "부동산 가격공시에 관한 법률 제3조(표준지공시지가)",
    publisher: "국가법령정보센터(법제처)·한국부동산원 법령 안내",
    url: "https://sct.reb.or.kr/law/landLaw.do",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "제3조 제1·4·5항 원문 대조. 조문은 저작권법 제7조상 보호 대상이 아니다.",
  },
  {
    title: "민법 제186조·제187조(부동산물권변동)",
    publisher: "국가법령정보센터(법제처)",
    url: "https://www.law.go.kr/lsLinkProc.do?jono=075000000^075100000^080600000^084300000&lsNm=%EB%AF%BC%EB%B2%95&mode=2",
    checkedAt: PUBLIC_DATA_CHECKED_AT,
    note: "제186조·제187조 원문 대조.",
  },
];

/** 법령 조문 원문 팩. checkedAt은 확인일이며 개정 시 원문 재대조가 필요하다. */
export function publicStatutes(): Statute[] {
  // 배치 28에서 확인한 조문은 확인일을 그대로 두고, 배치 30 신규·갱신분만
  // 새 확인일을 쓴다(확인하지 않은 조문을 확인한 것처럼 표시하지 않는다).
  const checkedAt = "2026-12-21";
  const checkedAt30 = PUBLIC_DATA_CHECKED_AT;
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
      article: "제12조(감정평가방법의 적용 및 시산가액 조정)",
      body: "① 감정평가법인등은 제14조부터 제26조까지의 규정에서 대상물건별로 정한 감정평가방법(이하 “주된 방법”이라 한다)을 적용하여 감정평가해야 한다. 다만, 주된 방법을 적용하는 것이 곤란하거나 부적절한 경우에는 다른 감정평가방법을 적용할 수 있다.\n② 감정평가법인등은 대상물건의 감정평가액을 결정하기 위하여 제1항에 따라 어느 하나의 감정평가방법을 적용하여 산정(算定)한 가액[이하 “시산가액(試算價額)”이라 한다]을 제11조 각 호의 감정평가방식 중 다른 감정평가방식에 속하는 하나 이상의 감정평가방법(이 경우 공시지가기준법과 그 밖의 비교방식에 속한 감정평가방법은 서로 다른 감정평가방식에 속한 것으로 본다)으로 산출한 시산가액과 비교하여 합리성을 검토해야 한다. 다만, 대상물건의 특성 등으로 인하여 다른 감정평가방법을 적용하는 것이 곤란하거나 불필요한 경우에는 그렇지 않다.\n③ 감정평가법인등은 제2항에 따른 검토 결과 제1항에 따라 산출한 시산가액의 합리성이 없다고 판단되는 경우에는 주된 방법 및 다른 감정평가방법으로 산출한 시산가액을 조정하여 감정평가액을 결정할 수 있다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt: checkedAt30,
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

    // ---- 배치 30 확장 (2026-12-22 원문 대조) ----
    {
      id: "public-statute-appraisal-act-3",
      lawName: "감정평가 및 감정평가사에 관한 법률",
      article: "제3조(기준)",
      body: "① 감정평가법인등이 토지를 감정평가하는 경우에는 그 토지와 이용가치가 비슷하다고 인정되는 「부동산 가격공시에 관한 법률」에 따른 표준지공시지가를 기준으로 하여야 한다. 다만, 적정한 실거래가가 있는 경우에는 이를 기준으로 할 수 있다.\n② 제1항에도 불구하고 감정평가법인등이 「주식회사 등의 외부감사에 관한 법률」에 따른 재무제표 작성 등 기업의 재무제표 작성에 필요한 감정평가와 담보권의 설정ㆍ경매 등 대통령령으로 정하는 감정평가를 할 때에는 해당 토지의 임대료, 조성비용 등을 고려하여 감정평가를 할 수 있다.\n③ 감정평가의 공정성과 합리성을 보장하기 위하여 감정평가법인등(소속 감정평가사를 포함한다)이 준수하여야 할 원칙과 기준은 국토교통부령으로 정한다.",
      promulgatedAt: "2023-05-09",
      effectiveAt: "2023-08-10",
      revisedAt: "2020-04-07",
      sourceUrl: PUBLIC_SOURCES[0].url,
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-price-act-3",
      lawName: "부동산 가격공시에 관한 법률",
      article: "제3조(표준지공시지가의 조사ㆍ평가 및 공시 등) 제1·4·5항",
      body: "① 국토교통부장관은 토지이용상황이나 주변 환경, 그 밖의 자연적ㆍ사회적 조건이 일반적으로 유사하다고 인정되는 일단의 토지 중에서 선정한 표준지에 대하여 매년 공시기준일 현재의 단위면적당 적정가격(이하 “표준지공시지가”라 한다)을 조사ㆍ평가하고, 제24조에 따른 중앙부동산가격공시위원회의 심의를 거쳐 이를 공시하여야 한다.\n④ 국토교통부장관이 제1항에 따라 표준지공시지가를 조사ㆍ평가하는 경우에는 인근 유사토지의 거래가격ㆍ임대료 및 해당 토지와 유사한 이용가치를 지닌다고 인정되는 토지의 조성에 필요한 비용추정액, 인근지역 및 다른 지역과의 형평성ㆍ특수성, 표준지공시지가 변동의 예측 가능성 등 제반사항을 종합적으로 참작하여야 한다.\n⑤ 국토교통부장관이 제1항에 따라 표준지공시지가를 조사ㆍ평가할 때에는 업무실적, 신인도(信認度) 등을 고려하여 둘 이상의 「감정평가 및 감정평가사에 관한 법률」에 따른 감정평가법인등에게 이를 의뢰하여야 한다. 다만, 지가 변동이 작은 경우 등 대통령령으로 정하는 기준에 해당하는 표준지에 대해서는 하나의 감정평가법인등에 의뢰할 수 있다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "2020-04-07",
      sourceUrl: "https://sct.reb.or.kr/law/landLaw.do",
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-2",
      lawName: "감정평가에 관한 규칙",
      article: "제2조(정의) 제1~4호",
      body: "이 규칙에서 사용하는 용어의 뜻은 다음 각 호와 같다.\n1. “시장가치”란 감정평가의 대상이 되는 토지등(이하 “대상물건”이라 한다)이 통상적인 시장에서 충분한 기간 동안 거래를 위하여 공개된 후 그 대상물건의 내용에 정통한 당사자 사이에 신중하고 자발적인 거래가 있을 경우 성립될 가능성이 가장 높다고 인정되는 대상물건의 가액(價額)을 말한다.\n2. “기준시점”이란 대상물건의 감정평가액을 결정하는 기준이 되는 날짜를 말한다.\n3. “기준가치”란 감정평가의 기준이 되는 가치를 말한다.\n4. “가치형성요인”이란 대상물건의 경제적 가치에 영향을 미치는 일반요인, 지역요인 및 개별요인 등을 말한다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-5",
      lawName: "감정평가에 관한 규칙",
      article: "제5조(시장가치기준 원칙)",
      body: "① 대상물건에 대한 감정평가액은 시장가치를 기준으로 결정한다.\n② 감정평가법인등은 제1항에도 불구하고 다음 각 호의 어느 하나에 해당하는 경우에는 대상물건의 감정평가액을 시장가치 외의 가치를 기준으로 결정할 수 있다.\n1. 법령에 다른 규정이 있는 경우\n2. 감정평가 의뢰인(이하 “의뢰인”이라 한다)이 요청하는 경우\n3. 감정평가의 목적이나 대상물건의 특성에 비추어 사회통념상 필요하다고 인정되는 경우\n③ 감정평가법인등은 제2항에 따라 시장가치 외의 가치를 기준으로 감정평가할 때에는 다음 각 호의 사항을 검토해야 한다. 다만, 제2항제1호의 경우에는 그렇지 않다.\n1. 해당 시장가치 외의 가치의 성격과 특징\n2. 시장가치 외의 가치를 기준으로 하는 감정평가의 합리성 및 적법성\n④ 감정평가법인등은 시장가치 외의 가치를 기준으로 하는 감정평가의 합리성 및 적법성이 결여(缺如)되었다고 판단할 때에는 의뢰를 거부하거나 수임(受任)을 철회할 수 있다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-6",
      lawName: "감정평가에 관한 규칙",
      article: "제6조(현황기준 원칙)",
      body: "① 감정평가는 기준시점에서의 대상물건의 이용상황(불법적이거나 일시적인 이용은 제외한다) 및 공법상 제한을 받는 상태를 기준으로 한다.\n② 감정평가법인등은 제1항에도 불구하고 다음 각 호의 어느 하나에 해당하는 경우에는 기준시점의 가치형성요인 등을 실제와 다르게 가정하거나 특수한 경우로 한정하는 조건(이하 “감정평가조건”이라 한다)을 붙여 감정평가할 수 있다.\n1. 법령에 다른 규정이 있는 경우\n2. 의뢰인이 요청하는 경우\n3. 감정평가의 목적이나 대상물건의 특성에 비추어 사회통념상 필요하다고 인정되는 경우\n③ 감정평가법인등은 제2항에 따라 감정평가조건을 붙일 때에는 감정평가조건의 합리성, 적법성 및 실현가능성을 검토해야 한다. 다만, 제2항제1호의 경우에는 그렇지 않다.\n④ 감정평가법인등은 감정평가조건의 합리성, 적법성이 결여되거나 사실상 실현 불가능하다고 판단할 때에는 의뢰를 거부하거나 수임을 철회할 수 있다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-8",
      lawName: "감정평가에 관한 규칙",
      article: "제8조(감정평가의 절차)",
      body: "감정평가법인등은 다음 각 호의 순서에 따라 감정평가를 해야 한다. 다만, 합리적이고 능률적인 감정평가를 위하여 필요할 때에는 순서를 조정할 수 있다.\n1. 기본적 사항의 확정\n2. 처리계획 수립\n3. 대상물건 확인\n4. 자료수집 및 정리\n5. 자료검토 및 가치형성요인의 분석\n6. 감정평가방법의 선정 및 적용\n7. 감정평가액의 결정 및 표시",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2022-01-21",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-rule-14",
      lawName: "감정평가에 관한 규칙",
      article: "제14조(토지의 감정평가)",
      body: "① 감정평가법인등은 법 제3조제1항 본문에 따라 토지를 감정평가할 때에는 공시지가기준법을 적용해야 한다.\n② 감정평가법인등은 공시지가기준법에 따라 토지를 감정평가할 때에 다음 각 호의 순서에 따라야 한다.\n1. 비교표준지 선정: 인근지역에 있는 표준지 중에서 대상토지와 용도지역ㆍ이용상황ㆍ주변환경 등이 같거나 비슷한 표준지를 선정할 것. 다만, 인근지역에 적절한 표준지가 없는 경우에는 인근지역과 유사한 지역적 특성을 갖는 동일수급권 안의 유사지역에 있는 표준지를 선정할 수 있다.\n2. 시점수정: 「부동산 거래신고 등에 관한 법률」 제19조에 따라 국토교통부장관이 조사ㆍ발표하는 비교표준지가 있는 시ㆍ군ㆍ구의 같은 용도지역 지가변동률을 적용할 것. 다만, 다음 각 목의 경우에는 그러하지 아니하다. 가. 같은 용도지역의 지가변동률을 적용하는 것이 불가능하거나 적절하지 아니하다고 판단되는 경우에는 공법상 제한이 같거나 비슷한 용도지역의 지가변동률, 이용상황별 지가변동률 또는 해당 시ㆍ군ㆍ구의 평균지가변동률을 적용할 것 나. 지가변동률을 적용하는 것이 불가능하거나 적절하지 아니한 경우에는 「한국은행법」 제86조에 따라 한국은행이 조사ㆍ발표하는 생산자물가지수에 따라 산정된 생산자물가상승률을 적용할 것\n3. 지역요인 비교\n4. 개별요인 비교\n5. 그 밖의 요인 보정: 대상토지의 인근지역 또는 동일수급권내 유사지역의 가치형성요인이 유사한 정상적인 거래사례 또는 평가사례 등을 고려할 것\n③ 감정평가법인등은 법 제3조제1항 단서에 따라 적정한 실거래가를 기준으로 토지를 감정평가할 때에는 거래사례비교법을 적용해야 한다.\n④ 감정평가법인등은 법 제3조제2항에 따라 토지를 감정평가할 때에는 제1항부터 제3항까지의 규정을 적용하되, 해당 토지의 임대료, 조성비용 등을 고려하여 감정평가할 수 있다.",
      promulgatedAt: "2023-09-14",
      effectiveAt: "2023-09-14",
      revisedAt: "2023-09-14",
      sourceUrl: PUBLIC_SOURCES[2].url,
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-civil-186",
      lawName: "민법",
      article: "제186조(부동산물권변동의 효력)",
      body: "부동산에 관한 법률행위로 인한 물권의 득실변경은 등기하여야 그 효력이 생긴다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "",
      sourceUrl: "https://www.law.go.kr/lsLinkProc.do?jono=075000000^075100000^080600000^084300000&lsNm=%EB%AF%BC%EB%B2%95&mode=2",
      checkedAt: checkedAt30,
      needsCheck: false,
    },
    {
      id: "public-statute-civil-187",
      lawName: "민법",
      article: "제187조(등기를 요하지 아니하는 부동산물권취득)",
      body: "상속, 공용징수, 판결, 경매 기타 법률의 규정에 의한 부동산에 관한 물권의 취득은 등기를 요하지 아니한다. 그러나 등기를 하지 아니하면 이를 처분하지 못한다.",
      promulgatedAt: "",
      effectiveAt: "",
      revisedAt: "",
      sourceUrl: "https://www.law.go.kr/lsLinkProc.do?jono=075000000^075100000^080600000^084300000&lsNm=%EB%AF%BC%EB%B2%95&mode=2",
      checkedAt: checkedAt30,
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
    // 배치 30: 조문 원문 근거 카드(출처는 각 조문, 2026-12-22 확인)
    ["시장가치의 정의는? (규칙 제2조 제1호)", "통상적인 시장에서 충분한 기간 동안 거래를 위하여 공개된 후, 대상물건의 내용에 정통한 당사자 사이에 신중하고 자발적인 거래가 있을 경우 성립될 가능성이 가장 높다고 인정되는 대상물건의 가액. (감정평가에 관한 규칙 제2조 제1호 원문, 2026-12-22 확인)"],
    ["시장가치 외의 가치로 결정할 수 있는 경우는? (규칙 제5조)", "① 법령에 다른 규정이 있는 경우 ② 의뢰인이 요청하는 경우 ③ 감정평가의 목적이나 대상물건의 특성에 비추어 사회통념상 필요하다고 인정되는 경우. ②·③은 가치의 성격·특징과 합리성·적법성을 검토해야 하고, 결여 시 의뢰 거부·수임 철회 가능. (규칙 제5조 원문, 2026-12-22 확인)"],
    ["현황기준 원칙과 감정평가조건은? (규칙 제6조)", "감정평가는 기준시점의 이용상황(불법·일시적 이용 제외) 및 공법상 제한을 받는 상태를 기준으로 한다. 법령 규정·의뢰인 요청·사회통념상 필요한 경우 조건을 붙일 수 있고, 합리성·적법성·실현가능성을 검토한다(법령 규정인 경우 제외). (규칙 제6조 원문, 2026-12-22 확인)"],
    ["공시지가기준법의 순서 5단계는? (규칙 제14조 제2항)", "비교표준지 선정 → 시점수정 → 지역요인 비교 → 개별요인 비교 → 그 밖의 요인 보정. 토지는 원칙적으로 공시지가기준법, 적정한 실거래가 기준이면 거래사례비교법. (규칙 제14조·감정평가법 제3조 원문, 2026-12-22 확인)"],
    ["감정평가 절차 7단계는? (규칙 제8조)", "기본적 사항의 확정 → 처리계획 수립 → 대상물건 확인 → 자료수집 및 정리 → 자료검토 및 가치형성요인의 분석 → 감정평가방법의 선정 및 적용 → 감정평가액의 결정 및 표시. 합리·능률을 위해 순서 조정 가능. (규칙 제8조 원문, 2026-12-22 확인)"],
    ["표준지공시지가 조사·평가 의뢰 원칙은? (부동산공시법 제3조)", "국토교통부장관이 매년 공시기준일 현재 단위면적당 적정가격을 조사·평가해 중앙부동산가격공시위원회 심의를 거쳐 공시한다. 업무실적·신인도를 고려해 둘 이상의 감정평가법인등에 의뢰하되, 지가 변동이 작은 경우 등 대통령령 기준 해당 시 하나에 의뢰할 수 있다. (부동산공시법 제3조 제1·5항 원문, 2026-12-22 확인)"],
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
    {
      id: "public-q-rule-5",
      subject: "감정평가관계법규",
      stem: "[연습용] 감정평가에 관한 규칙 제5조 제2항이 시장가치 외의 가치를 기준으로 결정할 수 있는 경우로 정하지 않은 것은?",
      choices: [
        "법령에 다른 규정이 있는 경우",
        "감정평가 의뢰인이 요청하는 경우",
        "감정평가의 목적이나 대상물건의 특성에 비추어 사회통념상 필요하다고 인정되는 경우",
        "감정평가법인등의 업무 편의를 위해 필요한 경우",
        "위 1~3 모두 규칙이 정한 경우이다",
      ],
      answerIndex: 3,
      explanation: "규칙 제5조 제2항은 법령 규정, 의뢰인 요청, 사회통념상 필요한 경우 세 가지만 정한다. 업무 편의는 해당하지 않는다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "감정평가에 관한 규칙",
    },
    {
      id: "public-q-rule-14",
      subject: "감정평가관계법규",
      stem: "[연습용] 감정평가에 관한 규칙 제14조 제2항 공시지가기준법의 순서로 옳은 것은?",
      choices: [
        "시점수정 → 비교표준지 선정 → 개별요인 비교 → 지역요인 비교 → 그 밖의 요인 보정",
        "비교표준지 선정 → 시점수정 → 지역요인 비교 → 개별요인 비교 → 그 밖의 요인 보정",
        "비교표준지 선정 → 지역요인 비교 → 시점수정 → 그 밖의 요인 보정 → 개별요인 비교",
        "그 밖의 요인 보정 → 시점수정 → 비교표준지 선정 → 지역요인 비교 → 개별요인 비교",
        "비교표준지 선정 → 시점수정 → 개별요인 비교 → 지역요인 비교 → 그 밖의 요인 보정",
      ],
      answerIndex: 1,
      explanation: "규칙 제14조 제2항: 비교표준지 선정, 시점수정, 지역요인 비교, 개별요인 비교, 그 밖의 요인 보정 순이다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "감정평가에 관한 규칙",
    },
    {
      id: "public-q-civil-186",
      subject: "민법",
      stem: "[연습용] 민법 제186조·제187조에 대한 설명으로 옳은 것은?",
      choices: [
        "매매로 인한 소유권 이전은 계약만으로 효력이 생긴다",
        "상속으로 취득한 부동산은 등기하지 않으면 처분할 수 없다",
        "판결로 취득한 부동산 물권은 등기하여야 취득 효력이 생긴다",
        "경매로 취득한 부동산은 등기 없이 처분할 수 있다",
        "법률행위로 인한 물권 득실변경은 인도하여야 효력이 생긴다",
      ],
      answerIndex: 1,
      explanation: "민법 제186조: 법률행위로 인한 부동산 물권 득실변경은 등기하여야 효력이 생긴다. 제187조: 상속·공용징수·판결·경매 등 법률 규정에 의한 취득은 등기를 요하지 않으나, 등기하지 않으면 처분하지 못한다. (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "물권",
    },
    {
      id: "public-q-price-act-3",
      subject: "감정평가관계법규",
      stem: "[연습용] 부동산 가격공시에 관한 법률 제3조 제5항의 표준지공시지가 조사·평가 의뢰 원칙은?",
      choices: [
        "항상 하나의 감정평가법인등에만 의뢰한다",
        "업무실적·신인도를 고려해 둘 이상의 감정평가법인등에 의뢰하되, 지가 변동이 작은 경우 등 대통령령 기준 해당 시 하나에 의뢰할 수 있다",
        "토지 소유자가 선정한 감정평가법인등에 의뢰한다",
        "중앙부동산가격공시위원회가 직접 조사·평가한다",
        "시장·군수·구청장이 의뢰한다",
      ],
      answerIndex: 1,
      explanation: "부동산공시법 제3조 제5항 원문 그대로이다. 공시는 국토교통부장관이 중앙부동산가격공시위원회 심의를 거쳐 한다(제1항). (직접 작성한 연습 문제)",
      source: "sample",
      createdAt: now,
      unit: "부동산 가격공시에 관한 법률",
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
    {
      id: "public-essay-rule-5-6",
      subject: "감정평가이론",
      title: "[연습] 시장가치기준 원칙과 현황기준 원칙의 예외",
      prompt:
        "감정평가에 관한 규칙 제5조(시장가치기준 원칙)와 제6조(현황기준 원칙)를 근거로, 각 원칙의 내용과 예외가 인정되는 경우, 예외 적용 시 검토 사항과 의뢰 거부·수임 철회가 가능한 경우를 비교하여 논하시오. (직접 작성한 연습 문항)",
      rubric: [
        {
          id: "r1",
          name: "시장가치기준 원칙과 예외 3가지(규칙 제5조 제1·2항)",
          maxScore: 8,
          axis: "law",
          keywords: ["시장가치", "법령", "의뢰인", "사회통념"],
          legalBasis: "감정평가에 관한 규칙 제5조",
        },
        {
          id: "r2",
          name: "현황기준 원칙과 감정평가조건(제6조 제1·2항)",
          maxScore: 8,
          axis: "law",
          keywords: ["기준시점", "이용상황", "공법상 제한", "감정평가조건"],
          legalBasis: "감정평가에 관한 규칙 제6조",
        },
        {
          id: "r3",
          name: "검토 사항과 의뢰 거부·수임 철회(제5조 제3·4항, 제6조 제3·4항)",
          maxScore: 9,
          axis: "law",
          keywords: ["합리성", "적법성", "실현가능성", "수임"],
          legalBasis: "감정평가에 관한 규칙 제5조·제6조",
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
 * - 조문: 팩에서 온 조문(id가 public-)은 새 팩 원문으로 갱신한다(배치 30).
 *   사용자가 직접 등록한 같은 조문은 요약본(needsCheck)일 때만 교체하고,
 *   확인한 조문은 그대로 둔다. 없으면 추가한다.
 * - 카드: 팩 카드(public-card-)는 뒷면·종류만 갱신하고 복습 기록·기한은
 *   보존한다. 앞면이 같은 사용자 카드는 건드리지 않는다.
 * - 문제·논술: 팩 문항(public-)은 내용만 갱신하고 북마크·등록일은 보존한다.
 * 두 번 실행해도 중복이 생기지 않는다(멱등).
 */
export function mergePublicPack(state: AppState, today: string): PublicPackResult {
  const statutes = [...state.statutes];
  let addedStatutes = 0;
  let updatedStatutes = 0;
  for (const pub of publicStatutes()) {
    const idx = statutes.findIndex(
      (s) => s.id === pub.id || (s.lawName === pub.lawName && s.article === pub.article),
    );
    if (idx === -1) {
      statutes.push(pub);
      addedStatutes += 1;
    } else if (
      // 팩 조문은 팩 확인일이 더 새것일 때만 갱신한다. 같은 확인일이면
      // 사용자가 대조·수정한 본문을 덮지 않는다.
      (statutes[idx].id === pub.id && statutes[idx].checkedAt < pub.checkedAt) ||
      statutes[idx].needsCheck ||
      statutes[idx].body.includes("[요약")
    ) {
      const prev = statutes[idx];
      const next = { ...pub, id: prev.id };
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        statutes[idx] = next;
        updatedStatutes += 1;
      }
    }
  }

  const pubCards = publicCards(today);
  const cards = state.cards.map((card) => {
    const pub = pubCards.find((c) => c.id === card.id);
    if (!pub) return card;
    // 복습 진행(dueDate·reviews·fsrs·intervalDays)은 그대로, 내용만 갱신.
    return { ...card, front: pub.front, back: pub.back, kind: pub.kind };
  });
  const cardFronts = new Set(cards.map((c) => c.front));
  const cardIds = new Set(cards.map((c) => c.id));
  const newCards = pubCards.filter((c) => !cardFronts.has(c.front) && !cardIds.has(c.id));

  const pubQuestions = publicQuestions();
  const questions = state.questions.map((q) => {
    const pub = pubQuestions.find((x) => x.id === q.id);
    return pub ? { ...pub, createdAt: q.createdAt, bookmarked: q.bookmarked } : q;
  });
  const questionIds = new Set(questions.map((q) => q.id));
  const newQuestions = pubQuestions.filter((q) => !questionIds.has(q.id));

  const pubEssays = publicEssays();
  const essays = state.essays.map((e) => {
    const pub = pubEssays.find((x) => x.id === e.id);
    return pub ? { ...pub, createdAt: e.createdAt } : e;
  });
  const essayIds = new Set(essays.map((e) => e.id));
  const newEssays = pubEssays.filter((e) => !essayIds.has(e.id));

  return {
    state: {
      ...state,
      statutes,
      cards: [...cards, ...newCards],
      questions: [...questions, ...newQuestions],
      essays: [...essays, ...newEssays],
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
