// 배치 49: 공식 기출(공공누리 제1유형·AI유형, 출처표시) 병합.
// 데이터 본문은 public/data/gichul1.json·gichul2.json에 두고 팩 적용 때만
// 내려받는다(첫 화면·초기 번들에 싣지 않음). 병합은 멱등하고, 사용자가
// 직접 고친 기출 항목(해설 추가 등)은 지문 비교로 보존한다.
import { contentFingerprint, packMergeDecision } from "./batch48.ts";
import type { AppState, EssayQuestion, Question } from "./types.ts";

export const GICHUL_CHECKED_AT = "2026-12-24";
export const GICHUL_ATTRIBUTION =
  "출처: 한국산업인력공단 Q-Net 기출문제 자료실·공공데이터포털 「국가전문자격 시험지 및 최종정답」 (공공누리 제1유형·인공지능 학습용, 출처표시). 2014년 자료부터 적용. 텍스트 추출 과정에서 표·그림은 원본 문제지와 다를 수 있습니다.";
export const GICHUL_QNET_URL =
  "https://www.q-net.or.kr/cst003.do?id=cst00309&gSite=L&gId=60";
export const GICHUL_ANSWER_URL =
  "https://www.q-net.or.kr/cst003.do?id=cst00310&gSite=L&gId=60";
/** 이번 배치에서 실제로 반영한 범위와 남은 범위(과장 금지). */
export const GICHUL_COVERAGE = {
  first: "1차 2014~2020년·2023~2026년 2,120문항(최종정답 기준, 2014·2015년은 4과목×40)",
  second:
    "2차 2014~2026년 145문항(텍스트 추출 124문항 + 스캔본 한국어 OCR 전사 21문항, 표·수치는 원본 확인)",
  remaining:
    "2021·2022년 1차 400문항은 정렬 검증(문항 수·보기 5개·번호 순서·정답 연결)을 마쳤고, 2026-12-25 표본 120문항·육안 전사 20문항으로 마커 제거 줄 크롭·청크 분할·띄어쓰기 복원을 시도해 일반 문항 한글 오류율이 4.5%에서 0.22%로 줄었지만, 박스·표 문항과 자모(ㄱㄴㄷㄹ)·한자(甲乙丙) 보기, 띄어쓰기 과분할이 기준에 못 미쳐 검수 없는 자동 반영은 0문항으로 판단해 원문 텍스트는 넣지 않고 색인·원본 링크만 둡니다. 2차 스캔본 나머지 11문항은 문제 경계 구분이 11/11 가능함을 확인했으나 텍스트 품질이 같은 이유로 미반영입니다. 2014년 이전(공공누리 적용 범위 밖)도 원문 미포함이며 2008~2026년 색인에서 Q-Net 원본으로 확인하세요. 공식 해설·2차 모범답안은 공개되지 않아 직접 작성 예시 기준만 표시합니다.",
};

export interface GichulIndexItem {
  board: "gichul" | "answer";
  year: number;
  round: number;
  title: string;
  seq: string;
  date: string;
  files: string[];
  url: string;
}

/** 복수·전원 정답 포함 정답 판정. */
export function isCorrectAnswer(
  q: Pick<Question, "answerIndex" | "acceptedAnswers">,
  choice: number,
): boolean {
  return q.acceptedAnswers?.length
    ? q.acceptedAnswers.includes(choice)
    : choice === q.answerIndex;
}

export function acceptedAnswerLabel(
  q: Pick<Question, "answerIndex" | "acceptedAnswers">,
): string {
  const list = q.acceptedAnswers?.length ? q.acceptedAnswers : [q.answerIndex];
  return list.length === 5
    ? "전원 정답"
    : list.map((a) => `${a + 1}번`).join("·");
}

const questionContent = (q: Question) => ({
  subject: q.subject, stem: q.stem, choices: q.choices,
  answerIndex: q.answerIndex, acceptedAnswers: q.acceptedAnswers,
  explanation: q.explanation, unit: q.unit, year: q.year,
  examRound: q.examRound, examNumber: q.examNumber,
  needsOriginal: q.needsOriginal, sourceMemo: q.sourceMemo,
});
const essayContent = (e: EssayQuestion) => ({
  subject: e.subject, title: e.title, prompt: e.prompt,
  modelAnswer: e.modelAnswer, rubric: e.rubric,
  year: e.year, examRound: e.examRound, examNumber: e.examNumber,
});

export interface GichulMergeResult {
  state: AppState;
  addedQuestions: number;
  addedEssays: number;
  updatedItems: number;
  preservedEdits: number;
}

/** 기출 팩 병합. 두 번 실행해도 중복이 없고 사용자 기록·수정은 보존된다. */
export function mergeGichulPack(
  state: AppState,
  packQuestions: Question[],
  packEssays: EssayQuestion[],
): GichulMergeResult {
  const fingerprints: Record<string, string> = { ...(state.packFingerprints ?? {}) };
  let updatedItems = 0;
  let preservedEdits = 0;

  const byId = new Map(packQuestions.map((q) => [q.id, q]));
  const questions = state.questions.map((q) => {
    const pub = byId.get(q.id);
    if (!pub) return q;
    const packFp = contentFingerprint(questionContent(pub));
    const decision = packMergeDecision(
      contentFingerprint(questionContent(q)), packFp, fingerprints[q.id],
    );
    fingerprints[q.id] = packFp;
    if (decision === "preserve-edit") { preservedEdits += 1; return q; }
    if (decision === "update") updatedItems += 1;
    return { ...pub, createdAt: q.createdAt, bookmarked: q.bookmarked };
  });
  const qIds = new Set(questions.map((q) => q.id));
  const newQuestions = packQuestions.filter((q) => !qIds.has(q.id));
  for (const q of newQuestions) fingerprints[q.id] = contentFingerprint(questionContent(q));

  const eById = new Map(packEssays.map((e) => [e.id, e]));
  const essays = state.essays.map((e) => {
    const pub = eById.get(e.id);
    if (!pub) return e;
    const packFp = contentFingerprint(essayContent(pub));
    const decision = packMergeDecision(
      contentFingerprint(essayContent(e)), packFp, fingerprints[e.id],
    );
    fingerprints[e.id] = packFp;
    if (decision === "preserve-edit") { preservedEdits += 1; return e; }
    if (decision === "update") updatedItems += 1;
    return { ...pub, createdAt: e.createdAt };
  });
  const eIds = new Set(essays.map((e) => e.id));
  const newEssays = packEssays.filter((e) => !eIds.has(e.id));
  for (const e of newEssays) fingerprints[e.id] = contentFingerprint(essayContent(e));

  return {
    state: {
      ...state,
      questions: [...questions, ...newQuestions],
      essays: [...essays, ...newEssays],
      packFingerprints: fingerprints,
    },
    addedQuestions: newQuestions.length,
    addedEssays: newEssays.length,
    updatedItems,
    preservedEdits,
  };
}

export function gichulCounts(state: AppState): { questions: number; essays: number } {
  return {
    questions: state.questions.filter((q) => q.source === "official").length,
    essays: state.essays.filter((e) => e.source === "official").length,
  };
}
