// valibot 1.6.0 (MIT, https://github.com/open-circle/valibot) 버전 고정
// 백업 가져오기 전 구조 검증. 기존 정규화(parseImportedState)는 그대로 두고,
// 무엇이 빠졌는지 한국어로 먼저 알려 주는 사전 점검으로만 쓴다.
import * as v from "valibot";

// 항목 내부의 깨진 값은 기존 정규화가 걸러내므로, 여기서는 목록 존재만 본다.
const recordArray = v.array(v.unknown());

const backupSchema = v.looseObject({
  questions: recordArray,
  attempts: recordArray,
  wrongNotes: recordArray,
  essays: recordArray,
  answers: recordArray,
  cards: recordArray,
  statutes: recordArray,
  usage: recordArray,
  completions: v.record(v.string(), v.unknown()),
});

const LABELS: Record<string, string> = {
  questions: "1차 문제",
  attempts: "풀이 기록",
  wrongNotes: "오답 노트",
  essays: "2차 문항",
  answers: "2차 답안",
  cards: "암기 카드",
  statutes: "법령 조문",
  usage: "사용량 기록",
  completions: "오늘 큐 완료 기록",
};

export interface BackupCheck {
  ok: boolean;
  problems: string[];
  counts: { label: string; count: number }[];
}

/** 백업 JSON 객체의 필수 구조를 점검한다. 데이터 자체는 바꾸지 않는다. */
export function checkBackupShape(data: unknown): BackupCheck {
  const result = v.safeParse(backupSchema, data);
  if (result.success) {
    const d = result.output;
    return {
      ok: true,
      problems: [],
      counts: [
        { label: LABELS.questions, count: d.questions.length },
        { label: LABELS.answers, count: d.answers.length },
        { label: LABELS.cards, count: d.cards.length },
        { label: LABELS.statutes, count: d.statutes.length },
      ],
    };
  }
  const problems = [...new Set(result.issues.map((issue) => {
    const key = String(issue.path?.[0]?.key ?? "");
    return LABELS[key] ? `${LABELS[key]}(${key}) 목록이 없거나 형식이 다릅니다.` : "백업 데이터 형식이 아닙니다.";
  }))];
  return { ok: false, problems, counts: [] };
}

/** 가져오기 확인 문구에 붙일 요약. 1차·2차를 같은 비중으로 나란히 보여준다. */
export function backupCheckSummary(check: BackupCheck): string {
  if (!check.ok) return check.problems.join(" ");
  return check.counts.map((c) => `${c.label} ${c.count}건`).join(" · ");
}

/** 앱 주소 QR에 담을 값. 현재 주소만 담고 데이터·키는 담지 않는다. */
export function appQrValue(origin: string): string {
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:" && url.hostname !== "localhost") return "";
    return url.origin + "/";
  } catch {
    return "";
  }
}

export interface TourStepDef {
  selector: string;
  title: string;
  description: string;
}

/** 처음 사용 안내 단계. 첫 화면 요소만 가리키고 새 카드를 쌓지 않는다. */
export const TOUR_STEPS: TourStepDef[] = [
  {
    selector: ".cockpit-hero",
    title: "학습 콕핏",
    description: "다음 일정 D-day, 오늘 진행, 1차·2차 균형을 한눈에 봅니다. 오늘 한 줄 목표를 적어 두세요.",
  },
  {
    selector: "nav.tabs",
    title: "학습 메뉴",
    description: "1차 퀴즈와 2차 첨삭 채점을 같은 비중으로 오갑니다. Alt+숫자 단축키도 됩니다.",
  },
  {
    selector: ".queue-list, .empty-state",
    title: "오늘 큐",
    description: "오늘 할 일이 순서대로 모입니다. 손잡이를 끌면 순서를 바꿀 수 있습니다.",
  },
];

export const TOUR_SEEN_KEY = "appraiser-tour-seen-v1";

export function shouldAutoTour(seen: string | null, hasData: boolean): boolean {
  return seen !== "1" && !hasData;
}
