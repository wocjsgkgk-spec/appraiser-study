import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeSyncDownload } from "../src/lib/batch63.ts";
import { coreAttempts, subjectStats, unitStats } from "../src/lib/quiz.ts";
import { interleaveByKind, resetSearchCache, searchAll } from "../src/lib/search.ts";
import { CSV_MAX_ROWS, parseCardsCsv, parseQuestionsCsv } from "../src/lib/csv.ts";
import { pruneThrottle, THROTTLE_WINDOW_MS } from "../src/lib/ops.ts";
import { seedState } from "../src/lib/seed.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("배치 67 P1: 동기화 다운로드 3방향 병합이 확인 대기 중 편집·설정을 살린다", () => {
  const base = seedState("2026-12-30");
  base.examDates = { first: "2027-04-03" };
  base.studyGoals = { weeklyFirst: 70, weeklySecond: 7, dailyMinutes: 60 };
  const remote = {
    ...base,
    examDates: { first: "2027-04-03" },
    answers: [{ id: "ans-1", essayId: "e1", text: "서버 답안", createdAt: "2026-12-30T00:00:00Z" }],
    wrongNotes: [{ questionId: "q1", wrongCount: 2, lastWrongAt: "2026-12-30T00:00:00Z", graduated: false }],
    quickNotes: [{ id: "n1", text: "옛 메모", createdAt: "2026-12-30T00:00:00Z" }],
  };
  // 확인 창 대기 중 이 기기에서: 일정 변경, 답안 수정, 오답 졸업, 메모 수정
  const local = {
    ...base,
    examDates: { first: "2027-04-10" },
    studyGoals: { weeklyFirst: 100, weeklySecond: 7, dailyMinutes: 60 },
    answers: [{ id: "ans-1", essayId: "e1", text: "대기 중 고친 답안", createdAt: "2026-12-30T00:00:00Z" }],
    wrongNotes: [{ questionId: "q1", wrongCount: 2, lastWrongAt: "2026-12-30T00:00:00Z", graduated: true }],
    quickNotes: [{ id: "n1", text: "대기 중 고친 메모", createdAt: "2026-12-30T00:00:00Z" }],
    lastBackupAt: "2026-12-30T02:00:00Z",
  };
  const baseWithRecords = {
    ...base,
    answers: remote.answers,
    wrongNotes: remote.wrongNotes,
    quickNotes: remote.quickNotes,
    lastBackupAt: "2026-12-29T00:00:00Z",
  };
  const merged = mergeSyncDownload(local, remote, baseWithRecords);
  assert.equal(merged.examDates.first, "2027-04-10", "대기 중 일정 변경 유지");
  assert.equal(merged.studyGoals.weeklyFirst, 100, "대기 중 목표 변경 유지");
  assert.equal(merged.answers.find((a) => a.id === "ans-1").text, "대기 중 고친 답안");
  assert.equal(merged.wrongNotes.find((n) => n.questionId === "q1").graduated, true, "대기 중 졸업 유지");
  assert.equal(merged.quickNotes.find((n) => n.id === "n1").text, "대기 중 고친 메모");
  assert.equal(merged.lastBackupAt, "2026-12-30T02:00:00Z", "백업 시각은 늦은 쪽");

  // 대기 전부터 달랐던 설정은 다운로드 의미대로 서버본을 따른다.
  const remoteChanged = { ...remote, examDates: { first: "2027-05-01" } };
  const merged2 = mergeSyncDownload(local, remoteChanged, baseWithRecords);
  assert.equal(merged2.examDates.first, "2027-05-01", "양쪽 변경이면 서버 우선");

  // base 없이 부르면 기존 동작(서버 우선) 유지, 중복 id는 한 번만.
  const dup = mergeSyncDownload(
    { ...base, attempts: [{ id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" }] },
    { ...base, attempts: [
      { id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" },
      { id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" },
    ] },
  );
  assert.equal(dup.attempts.length, 1);
});

test("배치 67 P1: 관련 자격 풀이가 과목·단원 통계에 섞이지 않는다", () => {
  const questions = [
    { id: "core-1", subject: "민법", stem: "핵심", choices: ["a","b","c","d","e"], answerIndex: 0, explanation: "", source: "official", createdAt: "", unit: "총칙" },
    { id: "rel-1", subject: "민법", stem: "관련", choices: ["a","b","c","d","e"], answerIndex: 0, explanation: "", source: "related", createdAt: "", unit: "관련단원" },
  ];
  const attempts = [
    { id: "a1", questionId: "core-1", subject: "민법", selected: 1, correct: false, at: "2026-12-30T00:00:00Z" },
    { id: "a2", questionId: "rel-1", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" },
    { id: "a3", questionId: "rel-1", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" },
  ];
  assert.equal(coreAttempts(attempts, questions).length, 1);
  const civil = subjectStats(attempts, questions).find((s) => s.subject === "민법");
  assert.equal(civil.total, 1);
  assert.equal(civil.accuracy, 0);
  const units = unitStats(questions, attempts);
  assert.ok(!units.some((u) => u.unit === "관련단원"), "관련 단원 제외");
  assert.equal(units.find((u) => u.unit === "총칙").total, 1);
});

test("배치 67 검색: 종류별 표면화와 제목 일치 우선, 캐시는 목록 참조 기준", () => {
  const base = seedState("2026-12-30");
  const mkQ = (i) => ({
    id: `q-${i}`, subject: "민법", stem: `표현대리 문제 ${i}`,
    choices: ["a","b","c","d","e"], answerIndex: 0, explanation: "표현대리 해설",
    source: "official", createdAt: "",
  });
  const state = {
    ...base,
    questions: Array.from({ length: 30 }, (_, i) => mkQ(i)),
    statutes: [{ id: "law-1", lawName: "민법", article: "제126조", body: "표현대리 조문 본문", promulgatedAt: "", effectiveAt: "", revisedAt: "", sourceUrl: "", checkedAt: "", needsCheck: false }],
    cards: [{ id: "card-1", front: "표현대리 카드", back: "요건", kind: "민법", intervalDays: 1, dueDate: "2026-12-30", reviews: 0, createdAt: "" }],
    essays: [{ id: "essay-1", subject: "감정평가이론", title: "표현대리 논술", prompt: "논하시오", rubric: [], source: "sample", createdAt: "" }],
  };
  resetSearchCache();
  const hits = searchAll(state, "표현대리", 8);
  const kinds = new Set(hits.map((h) => h.kind));
  assert.ok(kinds.has("법령 조문"), "조문이 상한 안에서 드러남");
  assert.ok(kinds.has("암기 카드"), "카드가 드러남");
  assert.ok(kinds.has("2차 문항"), "논술이 드러남");
  // 풀이 기록만 바뀐 새 상태에서도 같은 결과(색인 재사용 경로)
  const state2 = { ...state, attempts: [{ id: "x", questionId: "q-1", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" }] };
  assert.deepEqual(searchAll(state2, "표현대리", 8), hits);
  const interleaved = interleaveByKind([
    { kind: "1차 문제", id: "1" }, { kind: "1차 문제", id: "2" }, { kind: "법령 조문", id: "3" },
  ]);
  assert.deepEqual(interleaved.map((h) => h.id), ["1", "3", "2"]);
});

test("배치 67 CSV 가져오기 상한: 필드 길이와 행 수", () => {
  const longStem = "가".repeat(20000);
  const csv = [
    "subject,stem,choice1,choice2,choice3,choice4,choice5,answer,explanation,unit",
    `민법,${longStem},a,b,c,d,e,1,${"나".repeat(20000)},${"단".repeat(100)}`,
  ].join("\n");
  let n = 0;
  const { items } = parseQuestionsCsv(csv, () => `id-${n++}`, "2026-12-30T00:00:00Z");
  assert.equal(items.length, 1);
  assert.equal(items[0].stem.length, 10000);
  assert.equal(items[0].explanation.length, 10000);
  assert.equal(items[0].unit.length, 50);

  const cardCsv = ["front,back,kind", ...Array.from({ length: CSV_MAX_ROWS + 5 }, (_, i) => `앞${i},뒤${i},종류`)].join("\n");
  const cards = parseCardsCsv(cardCsv, () => `c-${n++}`, "2026-12-30", "2026-12-30T00:00:00Z");
  assert.equal(cards.items.length, CSV_MAX_ROWS);
  assert.equal(cards.skipped, 5);
});

test("배치 67 로그인 제한 맵 정리", () => {
  const now = 10_000_000;
  const map = new Map([
    ["old", { fails: 1, firstAt: now - THROTTLE_WINDOW_MS - 1, blockedUntil: 0 }],
    ["blocked", { fails: 5, firstAt: now - THROTTLE_WINDOW_MS - 1, blockedUntil: now + 1000 }],
    ["recent", { fails: 2, firstAt: now - 1000, blockedUntil: 0 }],
  ]);
  pruneThrottle(map, now);
  assert.deepEqual([...map.keys()].sort(), ["blocked", "recent"]);
});

test("배치 67 화면 배선: 시드 동적 import, 통계 분리, 병합 base 전달", () => {
  const page = read("../src/app/page.tsx");
  assert.match(page, /await import\("@\/lib\/seed"\)/);
  assert.doesNotMatch(page, /import \{ seedState \} from "@\/lib\/seed"/);
  const backup = read("../src/components/BackupTab.tsx");
  assert.match(backup, /mergeSyncDownload\(latest, remote, base, \{ propagateDeletions: false \}\)/);
  const quiz = read("../src/components/QuizTab.tsx");
  assert.match(quiz, /등록 분포\(감정평가사 문제 기준, 관련 자격 제외\)/);
  const batch39 = read("../src/lib/batch39.ts");
  assert.match(batch39, /from ".\/explanation.ts"/);
  assert.doesNotMatch(batch39, /batch61/);
  const notice = read("../docs/NOTICE.md");
  assert.match(notice, /배치 67/);
  assert.match(notice, /cropperjs/);
  assert.match(notice, /react-virtual/);
});
