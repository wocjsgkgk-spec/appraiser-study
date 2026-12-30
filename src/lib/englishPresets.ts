/**
 * 영어 대체 기준점수(시행령 별표 2). 응시 연도 공고로 재확인 필요.
 * 배치 68: 성적 탭이 이 프리셋 때문에 공개 자료 본문 청크(약 593KB)를
 * 받던 것을 막으려 데이터 행 없는 모듈로 분리했다.
 */
export const ENGLISH_PRESETS_CHECKED_AT = "2026-12-22";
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
