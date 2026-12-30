export const SUBJECTS_1 = [
  "민법",
  "경제학원론",
  "부동산학원론",
  "감정평가관계법규",
  "회계학",
] as const;
export type Subject1 = (typeof SUBJECTS_1)[number];

export const SUBJECTS_2 = [
  "감정평가실무",
  "감정평가이론",
  "감정평가 및 보상법규",
] as const;
export type Subject2 = (typeof SUBJECTS_2)[number];

export interface Question {
  id: string;
  subject: Subject1;
  stem: string;
  choices: string[]; // 5개
  answerIndex: number; // 0-4
  explanation: string;
  source: "sample" | "user" | "official" | "related";
  createdAt: string;
  /** 복수·전원 정답인 기출의 인정 정답(0-4). 없으면 answerIndex만 정답 */
  acceptedAnswers?: number[];
  examRound?: number;
  examNumber?: number;
  /** 표·그림 등 원본 문제지 확인이 필요한 문항 */
  needsOriginal?: boolean;
  /** 다시 볼 문제 표시 */
  bookmarked?: boolean;
  /** 단원 (예: 물권 변동) */
  unit?: string;
  /** 출제 연도 (기출) */
  year?: number;
  difficulty?: "하" | "중" | "상";
  sourceMemo?: string;
}

export type Confidence = "sure" | "vague" | "guess"; // 확실/애매/찍음

export interface Attempt {
  id: string;
  questionId: string;
  subject: Subject1;
  selected: number;
  correct: boolean;
  at: string;
  confidence?: Confidence;
  /** 풀이 시간(초) */
  seconds?: number;
  /**
   * 풀이 시점 문제 출처 스냅샷 (배치 70). 문제가 삭제되거나 공개 팩이
   * 적용되지 않은 상태로 복원돼도 관련 자격 풀이가 감정평가사 통계에
   * 섞이지 않게 한다. 구버전 기록에는 없음(현재 문제 출처로 추정).
   */
  source?: "sample" | "user" | "official" | "related";
}

export const WRONG_REASONS = ["개념 부족","조문 혼동","계산 실수","문제 오독","시간 부족","암기 부족"] as const;
export type WrongReason = (typeof WRONG_REASONS)[number];

export interface WrongNote {
  questionId: string;
  wrongCount: number;
  lastWrongAt: string;
  graduated: boolean;
  reason?: WrongReason;
  /** 애매·찍음으로 맞혀 수집된 경우 true (확실히 맞히면 졸업) */
  uncertain?: boolean;
  correctStreak?: number;
  /** 다음 복습 기한 yyyy-mm-dd (배치 71 간격 복습). 없으면 오늘 기한으로 본다 */
  dueDate?: string;
  /** 현재 복습 간격(일). 확실 정답마다 사다리를 오른다 */
  intervalDays?: number;
  lastReviewedAt?: string;
}

export type Axis = "law" | "ai"; // 법령 근거 / AI 판단

export interface RubricItem {
  id: string;
  name: string;
  maxScore: number;
  axis: Axis;
  keywords: string[];
  legalBasis?: string;
}

export interface EssayQuestion {
  id: string;
  subject: Subject2;
  title: string;
  prompt: string;
  rubric: RubricItem[];
  /** 모범답안·학원 채점안 (선택 업로드, 보정 자료) */
  modelAnswer?: string;
  source: "sample" | "user" | "official";
  createdAt: string;
  year?: number;
  examRound?: number;
  examNumber?: number;
}

export interface GradeItem {
  rubricId: string;
  name: string;
  axis: Axis;
  score: number;
  maxScore: number;
  reason: string;
  legalBasis?: string;
  missingKeywords: string[];
  /** 법령 근거 항목인데 근거 조문을 제시할 수 없어 확인이 필요한 경우 */
  needsCheck?: boolean;
  /** 사용자 조정 점수. 있으면 최종 점수는 이 값을 쓴다 */
  adjustedScore?: number;
  adjustReason?: string;
}

export type AnnotationKind =
  | "good" // 잘 쓴 부분
  | "missing" // 쟁점 누락
  | "law-error" // 법규 오류/확인 필요
  | "structure" // 구성·표현
  | "suggestion"; // 개선 제안

export interface Annotation {
  paragraphIndex: number; // 0부터, -1이면 답안 전체
  kind: AnnotationKind;
  axis: Axis;
  text: string;
  suggestion?: string;
  scoreImpact: number; // 가점 +, 감점 -, 없음 0
  needsCheck?: boolean;
  /** 사용자 수용/반박/보류 기록 (보정 데이터) */
  verdict?: "accept" | "rebut" | "hold";
  verdictReason?: string;
}

export interface GradeResult {
  total: number;
  maxTotal: number;
  items: GradeItem[];
  annotations: Annotation[];
  summary: string;
  provider: string; // gemini | anthropic | openai | rule-based
  referenceOnly: boolean;
  gradedAt: string;
}

/** 답안 작성 방식. 자필 업로드가 기본, 컴퓨터 작성도 유지한다. 구버전 기록에는 없음 */
export type AnswerInputMode = "handwritten" | "typed";

/**
 * 자필 답안 파일 메타데이터.
 * 파일 본문(PDF·이미지 바이트)은 브라우저 저장 한계 때문에 저장하지 않는다.
 * 본문은 업로드한 화면 세션에서만 미리보기로 쓰고, 새로고침·탭 이동 후에는
 * 다시 올려야 한다. 따라서 JSON 백업에도 파일 본문은 포함되지 않는다.
 */
export interface HandwrittenFileMeta {
  /** 대표 파일명 (이미지 여러 장이면 "첫 파일명 외 n개") */
  name: string;
  mimeType: string;
  /** 파일 합계 용량(바이트) */
  sizeBytes: number;
  kind: "pdf" | "image";
  /** PDF 쪽수 추정 또는 이미지 장수. 모르면 없음 */
  pageCount?: number;
  uploadedAt: string;
  /** 채점 텍스트를 어디서 얻었는지: PDF 텍스트 레이어 추출 / 수동 입력 */
  textSource: "pdf-text" | "manual";
  /** 파일 내용 SHA-256(hex). 같은 이름 다른 내용 구분용(배치 73) */
  hash?: string;
}

/** 자필 답안 페이지 위에 얹는 첨삭 메모. 좌표는 페이지(뷰어) 영역 기준 % */
export interface PageMemo {
  id: string;
  page: number; // 1부터
  x: number; // 0-100 (%)
  y: number; // 0-100 (%)
  kind: AnnotationKind;
  text: string;
  createdAt: string;
}

/**
 * 펜 첨삭 획의 한 점: [x, y, pressure?].
 * x·y는 메모와 같은 스테이지 기준 % (0-100, 소수 1자리),
 * pressure는 0-1 (펜 압력. 없으면 렌더링 때 0.5로 본다).
 */
export type StrokePoint = [number, number] | [number, number, number];

/** 자필 원문 위에 그은 펜 첨삭 획 하나 (배치 65). 구버전 기록에는 없음 */
export interface PageStroke {
  id: string;
  page: number; // 1부터
  /** #rrggbb. 기본 1색(빨간 펜)만 쓰지만 기록 호환을 위해 필드로 둔다 */
  color: string;
  /** 굵기: 스테이지 너비 대비 % (얇게 0.35 / 굵게 0.7). 화면 크기가 바뀌어도 비율 유지 */
  width: number;
  points: StrokePoint[];
}

export interface AnswerRecord {
  id: string;
  essayId: string;
  text: string;
  createdAt: string;
  grade?: GradeResult;
  /** 답안 훈련·모의고사에서 걸린 시간(초). 일반 작성은 없음 */
  seconds?: number;
  /** 설정한 제한 시간(초) */
  limitSeconds?: number;
  mode?: "free" | "timed" | "mock";
  /** 자필 업로드/컴퓨터 작성 구분 (구버전 기록에는 없음) */
  inputMode?: AnswerInputMode;
  /** 자필 파일 메타데이터만 저장한다. 파일 본문은 저장·백업에 포함되지 않는다 */
  file?: HandwrittenFileMeta;
  /** 페이지 좌표 첨삭 메모 (자필 답안) */
  pageMemos?: PageMemo[];
  /** 펜 첨삭 획 (자필 답안, 배치 65). 획이 없으면 비운다 */
  pageStrokes?: PageStroke[];
}

export type CardRating = "unknown" | "vague" | "known"; // 모름/애매/앎

export interface Card {
  id: string;
  front: string;
  back: string;
  kind: string;
  intervalDays: number;
  dueDate: string; // yyyy-mm-dd
  reviews: number;
  /** 유예 중이면 복습 큐에서 제외한다 (배치 71 정식 필드) */
  suspended?: boolean;
  lastRating?: CardRating;
  createdAt: string;
  /** FSRS 상태 (ts-fsrs). 없으면 첫 복습 때 초기화된다. */
  fsrs?: { stability: number; difficulty: number; state: number; lapses: number; lastReview?: string };
}

export interface Statute {
  id: string;
  lawName: string;
  article: string;
  body: string;
  promulgatedAt: string; // 공포일
  effectiveAt: string; // 시행일
  revisedAt: string; // 개정일
  sourceUrl: string;
  checkedAt: string; // 마지막 확인일
  needsCheck: boolean;
}

export interface UsageRecord {
  id: string;
  at: string;
  provider: string;
  tokensIn: number;
  tokensOut: number;
}

export interface AppState {
  version: 1;
  questions: Question[];
  attempts: Attempt[];
  wrongNotes: WrongNote[];
  essays: EssayQuestion[];
  answers: AnswerRecord[];
  cards: Card[];
  statutes: Statute[];
  usage: UsageRecord[];
  /** 날짜(yyyy-mm-dd) -> 완료한 큐 과제 id 목록 */
  completions: Record<string, string[]>;
  /** 날짜(yyyy-mm-dd) -> 수동 체크한 오늘의 미션 id 목록 (배치 22, 구버전 백업에는 없음) */
  missionCompletions?: Record<string, string[]>;
  mockExams?: MockExamRecord[];
  /** 2차 모의고사 기록 (구버전 백업에는 없을 수 있음) */
  essayMocks?: EssayMockRecord[];
  /** 계산 연습 기록 */
  calcAttempts?: CalcAttemptRecord[];
  /** 법규 빈칸 학습 기록 */
  clozeAttempts?: ClozeAttemptRecord[];
  /** 시험 일정 (yyyy-mm-dd). D-day·마일스톤·캘린더 내보내기용, 미설정 가능 */
  examDates?: ExamDates;
  studyGoals?: { weeklyFirst?: number; weeklySecond?: number; dailyMinutes?: number };
  queueOrder?: string[];
  englishScore?: { test?: string; score?: number; target?: number; expiresAt?: string };
  studyLogs?: StudyLog[];
  /** 마지막 JSON 백업 내보내기 시각 (ISO) */
  lastBackupAt?: string;
  /** 마지막 기기 간 동기화(업로드/다운로드) 시각 (ISO) */
  lastSyncAt?: string;
  plan?: { targetYear?: number; restDays?: string };
  /** 빠른 메모 (배치 23, 구버전 백업에는 없음) */
  quickNotes?: QuickNote[];
  /** 7일 계획표 체크 (배치 24, 날짜 -> first/second) */
  planChecks?: Record<string, string[]>;
  /** 공개 팩 적용 시점 내용 지문 (배치 48, 항목 id -> 지문). 사용자 수정 보존용 */
  packFingerprints?: Record<string, string>;
  /**
   * 삭제한 팩 항목 id 목록 (배치 79 툼스톤). 팩 재적용·동기화
   * 병합에서 삭제한 팩 카드·조문·연습 항목이 되살아나지 않게 한다.
   * 구버전 백업에는 없다.
   */
  packTombstones?: string[];
}

export interface QuickNote {
  id: string;
  text: string;
  pinned?: boolean;
  createdAt: string;
}

/** 사용자가 직접 넣는 일정(합격자 발표, 영어 성적 제출 마감 등) */
export interface ExamMilestone {
  id: string;
  label: string;
  date: string; // yyyy-mm-dd
  done?: boolean;
}

export interface ExamDates {
  first?: string;
  second?: string;
  /** 원서 접수 시작일 */
  applyStart?: string;
  /** 원서 접수 종료일 */
  applyEnd?: string;
  milestones?: ExamMilestone[];
  /** 앱을 열 때 알릴 기준(일 전). 기본 7 */
  remindDays?: number;
}

export interface StudyLog {
  id: string;
  date: string; // yyyy-mm-dd
  subject: string;
  minutes: number;
  memo?: string;
}

export interface MockExamRecord {
  id: string;
  at: string;
  total: number;
  correct: number;
  seconds: number;
  bySubject: { subject: Subject1; total: number; correct: number }[];
  /** 배치 77: 연도별 실전 세트면 그 연도. 혼합 모의는 없음(구버전 호환) */
  year?: number;
  questionIds?: string[];
  /** 연도 세트에서 표·수식 누락으로 제외한 문항 수 */
  excludedMissing?: number;
}

export interface EssayMockRecord {
  id: string;
  at: string;
  essayIds: string[];
  seconds: number;
  limitSeconds: number;
  totalScore: number;
  maxScore: number;
  /** 배치 78: 연도×과목 실전 세트면 그 연도·과목 */
  year?: number;
  subject?: Subject2;
}

export interface CalcAttemptRecord {
  id: string;
  at: string;
  kind: string;
  correctSteps: number;
  totalSteps: number;
  firstWrongStep: number; // -1이면 전부 정답
}

export interface ClozeAttemptRecord {
  id: string;
  at: string;
  statuteId: string;
  correct: number;
  total: number;
}
