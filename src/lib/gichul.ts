// 배치 49: 공식 기출(공공누리 제1유형·AI유형, 출처표시) 병합.
// 데이터 본문은 public/data/gichul1.json·gichul2.json에 두고 팩 적용 때만
// 내려받는다(첫 화면·초기 번들에 싣지 않음). 병합은 멱등하고, 사용자가
// 직접 고친 기출 항목(해설 추가 등)은 지문 비교로 보존한다.
import {
  contentFingerprint,
  essayPackContent,
  packFingerprintAfterMerge,
  packMergeDecision,
  questionPackContent,
} from "./batch48.ts";
import type { AppState, EssayQuestion, Question } from "./types.ts";

export const GICHUL_CHECKED_AT = "2026-12-30";
export const GICHUL_ATTRIBUTION =
  "출처: 한국산업인력공단 Q-Net 기출문제 자료실·공공데이터포털 「국가전문자격 시험지 및 최종정답」 (공공누리 제1유형·인공지능 학습용, 출처표시). 2014년 자료부터 적용. 텍스트 추출 과정에서 표·그림은 원본 문제지와 다를 수 있습니다.";
export const GICHUL_QNET_URL =
  "https://www.q-net.or.kr/cst003.do?id=cst00309&gSite=L&gId=60";
export const GICHUL_ANSWER_URL =
  "https://www.q-net.or.kr/cst003.do?id=cst00310&gSite=L&gId=60";
/** 이번 배치에서 실제로 반영한 범위와 남은 범위(과장 금지). */
export const GICHUL_COVERAGE = {
  first: "1차 2014~2026년 2,520문항(최종정답 기준, 2014·2015년은 4과목×40, 2021·2022년은 스캔본 OCR 전사 후 육안 검수)",
  second:
    "2차 2014~2026년 156문항(텍스트 추출 124문항 + 스캔본 OCR 전사 21문항 + 육안 전사 11문항, 표·수치는 원본 확인)",
  remaining:
    "2014년 이전은 공공누리 적용 범위 밖이라 원문을 넣지 않고 2008~2026년 색인·Q-Net 원본 링크만 둡니다. 2021·2022년 1차와 2차 스캔본은 OCR 전사 후 전 문항 육안 검수를 거쳤으나 띄어쓰기 과분할이 남을 수 있고 표·그림·수식 문항은 원본 확인 표시를 유지합니다. 공식 1차 해설·2차 모범답안·채점기준은 공개되지 않아, 법령 조문 근거로 직접 작성한 해설 메모와 예시 채점기준·예시 목차만 표시합니다.",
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

// 배치 70: 지문 정의는 batch48.questionPackContent/essayPackContent 단일 정의를 쓴다.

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
  // 배치 79: 삭제한 팩 항목(툼스톤)은 재적용 때 되살리지 않는다.
  const tombstones = new Set(state.packTombstones ?? []);
  let updatedItems = 0;
  let preservedEdits = 0;
  const recordFingerprint = (
    id: string,
    decision: "keep" | "update" | "preserve-edit",
    stored: string | undefined,
    packFp: string,
  ) => {
    const next = packFingerprintAfterMerge(decision, stored, packFp);
    if (next === undefined) delete fingerprints[id];
    else fingerprints[id] = next;
  };

  const byId = new Map(packQuestions.map((q) => [q.id, q]));
  const questions: Question[] = [];
  for (const q of state.questions) {
    const pub = byId.get(q.id);
    if (!pub) { questions.push(q); continue; }
    if (tombstones.has(q.id)) continue;
    const packFp = contentFingerprint(questionPackContent(pub));
    const stored = fingerprints[q.id];
    const decision = packMergeDecision(
      contentFingerprint(questionPackContent(q)), packFp, stored,
    );
    // 배치 79: preserve-edit 때 기준 지문을 전진시키지 않는다.
    recordFingerprint(q.id, decision, stored, packFp);
    if (decision === "preserve-edit") { preservedEdits += 1; questions.push(q); continue; }
    if (decision === "update") updatedItems += 1;
    questions.push({ ...pub, createdAt: q.createdAt, bookmarked: q.bookmarked });
  }
  const qIds = new Set(questions.map((q) => q.id));
  const newQuestions = packQuestions.filter(
    (q) => !qIds.has(q.id) && !tombstones.has(q.id),
  );
  for (const q of newQuestions) fingerprints[q.id] = contentFingerprint(questionPackContent(q));

  const eById = new Map(packEssays.map((e) => [e.id, e]));
  const essays: EssayQuestion[] = [];
  for (const e of state.essays) {
    const pub = eById.get(e.id);
    if (!pub) { essays.push(e); continue; }
    if (tombstones.has(e.id)) continue;
    const packFp = contentFingerprint(essayPackContent(pub));
    const stored = fingerprints[e.id];
    const decision = packMergeDecision(
      contentFingerprint(essayPackContent(e)), packFp, stored,
    );
    recordFingerprint(e.id, decision, stored, packFp);
    if (decision === "preserve-edit") { preservedEdits += 1; essays.push(e); continue; }
    if (decision === "update") updatedItems += 1;
    essays.push({ ...pub, createdAt: e.createdAt });
  }
  const eIds = new Set(essays.map((e) => e.id));
  const newEssays = packEssays.filter(
    (e) => !eIds.has(e.id) && !tombstones.has(e.id),
  );
  for (const e of newEssays) fingerprints[e.id] = contentFingerprint(essayPackContent(e));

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

export function gichulCounts(state: AppState): { questions: number; essays: number; related: number } {
  return {
    questions: state.questions.filter((q) => q.source === "official").length,
    essays: state.essays.filter((e) => e.source === "official").length,
    related: state.questions.filter((q) => q.source === "related").length,
  };
}

/** 배치 59: 관련 자격 기출 범위(감정평가사 기출과 구분). */
export const RELATED_COVERAGE =
  "관련 자격 기출 690문항(공인중개사 부동산학개론·민법 240, 주택관리사보 회계원리·민법 240, 공인노무사 민법·경제학원론 210; 2023~2025년, 공공데이터포털 구조화 데이터, 공공누리 제1유형·인공지능 학습용). 감정평가사 기출이 아니며 1차 탭의 관련 자격 기출 모드에서 따로 풉니다.";
