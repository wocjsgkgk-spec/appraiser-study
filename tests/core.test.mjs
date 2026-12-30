import assert from "node:assert/strict";
import test from "node:test";
import { dueCards, nextInterval, reviewCard } from "../src/lib/cards.ts";
import { normalizeAiGrade, ruleBasedGrade, splitParagraphs } from "../src/lib/grading.ts";
import { parseLawSearch, buildLawSearchUrl } from "../src/lib/law.ts";
import { buildTodayQueue } from "../src/lib/queue.ts";
import {
  activeWrongQuestions,
  applyAttemptToWrongNotes,
  subjectStats,
} from "../src/lib/quiz.ts";
import { seedState } from "../src/lib/seed.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";
import { summarizeUsage } from "../src/lib/usage.ts";

test("과목별 정답률과 과락 위험(40% 미만)", () => {
  const attempts = [
    { id: "1", questionId: "q1", subject: "민법", selected: 0, correct: true, at: "" },
    { id: "2", questionId: "q2", subject: "민법", selected: 0, correct: false, at: "" },
    { id: "3", questionId: "q3", subject: "민법", selected: 0, correct: false, at: "" },
    { id: "4", questionId: "q4", subject: "민법", selected: 0, correct: false, at: "" },
  ];
  const stats = subjectStats(attempts);
  const minbeop = stats.find((s) => s.subject === "민법");
  assert.equal(minbeop.accuracy, 25);
  assert.equal(minbeop.failRisk, true);
  const econ = stats.find((s) => s.subject === "경제학원론");
  assert.equal(econ.accuracy, null);
  assert.equal(econ.failRisk, false);
});

test("오답 자동 수집과 졸업", () => {
  let notes = applyAttemptToWrongNotes([], "q1", false, "2026-12-17T00:00:00Z");
  assert.equal(notes[0].wrongCount, 1);
  notes = applyAttemptToWrongNotes(notes, "q1", false, "2026-12-18T00:00:00Z");
  assert.equal(notes[0].wrongCount, 2);
  // 배치 71 간격 복습: 확실 정답 1회로는 졸업하지 않고 사다리를 오른다
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-19T00:00:00Z");
  assert.equal(notes[0].graduated, false);
  assert.equal(notes[0].dueDate, "2026-12-22");
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-22T00:00:00Z");
  assert.equal(notes[0].dueDate, "2026-12-29");
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-29T00:00:00Z");
  assert.equal(notes[0].graduated, true);
  const questions = [{ id: "q1" }, { id: "q2" }];
  assert.equal(activeWrongQuestions(questions, notes).length, 0);
});

test("암기 카드 간격 규칙과 다음 복습일", () => {
  assert.equal(nextInterval(10, "unknown"), 1);
  assert.equal(nextInterval(1, "vague"), 2);
  assert.equal(nextInterval(30, "vague"), 7);
  assert.equal(nextInterval(2, "known"), 4);
  assert.equal(nextInterval(50, "known"), 60);
  const card = {
    id: "c1", front: "q", back: "a", kind: "용어 정의",
    intervalDays: 3, dueDate: "2026-12-17", reviews: 0, createdAt: "",
  };
  const reviewed = reviewCard(card, "known", "2026-12-17");
  assert.ok(reviewed.intervalDays >= 1);
  assert.ok(reviewed.fsrs && reviewed.fsrs.stability > 0);
  assert.equal(dueCards([reviewed], "2026-12-17").length, 0);
  assert.equal(dueCards([reviewed], reviewed.dueDate).length, 1);
  const again = reviewCard(reviewed, "unknown", reviewed.dueDate);
  assert.ok(again.intervalDays <= reviewed.intervalDays);
});

test("오늘 큐 생성: 오답·카드가 있을 때만 해당 과제 포함, 완료 체크 반영", () => {
  const state = seedState("2026-12-17");
  const queue = buildTodayQueue(state, "2026-12-17", { wrongCount: 2, dueCardCount: 3 });
  assert.deepEqual(
    queue.map((t) => t.id),
    ["wrong-review", "card-review", "essay-1", "quiz-10", "calc-1", "law-check", "backup-due"], // 배치 27: 백업 미실시 경고
  );
  state.completions["2026-12-17"] = ["essay-1"];
  const queue2 = buildTodayQueue(state, "2026-12-17", { wrongCount: 0, dueCardCount: 0 });
  assert.equal(queue2.find((t) => t.id === "essay-1").done, true);
  assert.equal(queue2.some((t) => t.id === "wrong-review"), false);
});

test("규칙 기반 채점: 키워드·목차·조문 인용 검사와 참고용 표시", () => {
  const state = seedState("2026-12-17");
  const essay = state.essays[0];
  const answer = state.answers[0].text;
  const grade = ruleBasedGrade(essay, answer);
  assert.equal(grade.provider, "rule-based");
  assert.equal(grade.referenceOnly, true);
  assert.equal(grade.maxTotal, 30);
  assert.ok(grade.total > 15, `total=${grade.total}`);
  assert.ok(grade.annotations.some((a) => a.kind === "good"));
  // 법령/AI 축 구분
  assert.ok(grade.items.some((i) => i.axis === "law"));
  assert.ok(grade.items.some((i) => i.axis === "ai"));

  const weak = ruleBasedGrade(essay, "짧은 답안");
  assert.ok(weak.annotations.some((a) => a.kind === "missing"));
  assert.ok(weak.annotations.some((a) => a.kind === "structure"));
  const lawCheck = weak.annotations.find((a) => a.kind === "law-error");
  assert.equal(lawCheck.needsCheck, true);
  assert.equal(lawCheck.scoreImpact, 0);
});

test("문단 분리", () => {
  assert.deepEqual(splitParagraphs("가\n\n나\n\n\n다"), ["가", "나", "다"]);
});

test("AI 채점 응답 정규화: 배점 초과 점수는 잘리고 축은 기준표를 따른다", () => {
  const essay = seedState("2026-12-17").essays[0];
  const grade = normalizeAiGrade(
    {
      items: [{ rubricId: "r1", score: 999, reason: "근거", missingKeywords: [] }],
      annotations: [
        { paragraphIndex: 0, kind: "good", axis: "law", text: "좋음", scoreImpact: 3 },
        { paragraphIndex: -1, kind: "bogus", axis: "x", text: "기타" },
      ],
      summary: "총평",
    },
    essay,
    "gemini",
  );
  assert.equal(grade.items[0].score, 10);
  assert.equal(grade.items[0].axis, "law");
  assert.equal(grade.annotations[1].kind, "structure");
  assert.equal(normalizeAiGrade(null, essay, "gemini"), null);
});

test("사용량 집계와 무료 한도 남은 추정", () => {
  const now = new Date("2026-12-17T12:00:00Z");
  const usage = [
    { id: "1", at: "2026-12-17T01:00:00Z", provider: "gemini", tokensIn: 100, tokensOut: 50 },
    { id: "2", at: "2026-12-01T01:00:00Z", provider: "gemini", tokensIn: 200, tokensOut: 100 },
    { id: "3", at: "2026-11-30T01:00:00Z", provider: "gemini", tokensIn: 999, tokensOut: 999 },
  ];
  const s = summarizeUsage(usage, now, { dailyCallLimit: 100, monthlyTokenLimit: 1000 });
  assert.equal(s.todayCalls, 1);
  assert.equal(s.monthCalls, 2);
  assert.equal(s.monthTokens, 450);
  assert.equal(s.remainingTodayCalls, 99);
  assert.equal(s.remainingMonthTokens, 550);
});

test("백업 내보내기/가져오기 검증", () => {
  const state = seedState("2026-12-17");
  const restored = parseImportedState(exportState(state));
  assert.equal(restored.questions.length, state.questions.length);
  assert.throws(() => parseImportedState("not json"));
  assert.throws(() => parseImportedState('{"questions":[]}'));
});

test("샘플 데이터 구성: 1차 5과목+공개 팩 연습, 논술 과목별+답안, 조문 원문 팩", () => {
  const state = seedState("2026-12-17");
  assert.ok(state.questions.length >= 9);
  assert.equal(new Set(state.questions.map((q) => q.subject)).size, 5);
  assert.ok(state.questions.every((q) => q.choices.length === 5 && q.source === "sample"));
  assert.ok(state.essays.length >= 4);
  assert.equal(new Set(state.essays.map((e) => e.subject)).size, 3);
  assert.equal(state.answers.length, 1);
  assert.ok(state.statutes.length >= 12);
  assert.ok(state.statutes.every((s) => !s.needsCheck && s.sourceUrl.length > 0 && s.checkedAt));
});

test("법령 API URL과 응답 파싱", () => {
  const url = buildLawSearchUrl("OC값", "감정평가");
  assert.ok(url.startsWith("https://www.law.go.kr/DRF/lawSearch.do?"));
  const hits = parseLawSearch({
    LawSearch: {
      law: [
        {
          법령명한글: "감정평가 및 감정평가사에 관한 법률",
          법령ID: "123",
          공포일자: "20240101",
          시행일자: "20240701",
          법령상세링크: "/DRF/lawService.do?ID=123",
        },
      ],
    },
  });
  assert.equal(hits.length, 1);
  assert.equal(hits[0].lawId, "123");
  assert.deepEqual(parseLawSearch(null), []);
  assert.deepEqual(parseLawSearch({}), []);
});

import { last7DaysActivity, pickMockQuestions, scoreMock, wrongReasonStats } from "../src/lib/exam.ts";

test("모의고사 출제 과목 균형과 채점", () => {
  const state = seedState("2026-12-17");
  const picked = pickMockQuestions(state.questions, 20, 42);
  assert.equal(picked.length, Math.min(20, state.questions.length));
  const answers = Object.fromEntries(picked.map((q) => [q.id, q.answerIndex]));
  const rec = scoreMock(picked, answers, 600, "2026-12-17T00:00:00Z", "m1");
  assert.equal(rec.correct, rec.total);
  const wrong = scoreMock(picked, {}, 60, "2026-12-17T00:00:00Z", "m2");
  assert.equal(wrong.correct, 0);
});

test("최근 7일 활동과 오답 이유 통계", () => {
  const state = seedState("2026-12-17");
  state.attempts = [
    { id: "a1", questionId: "q1", subject: "민법", selected: 0, correct: true, at: "2026-12-17T01:00:00Z" },
    { id: "a2", questionId: "q2", subject: "민법", selected: 1, correct: false, at: "2026-12-16T01:00:00Z" },
  ];
  const days = last7DaysActivity(state, "2026-12-17");
  assert.equal(days.length, 7);
  assert.equal(days[6].attempts, 1);
  assert.equal(days[5].correct, 0);
  const reasons = wrongReasonStats([
    { questionId: "q1", wrongCount: 1, lastWrongAt: "", graduated: false, reason: "조문 혼동" },
    { questionId: "q2", wrongCount: 1, lastWrongAt: "", graduated: true, reason: "조문 혼동" },
  ]);
  assert.deepEqual(reasons, [{ reason: "조문 혼동", count: 1 }]);
});
