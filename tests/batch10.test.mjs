import assert from "node:assert/strict";
import test from "node:test";
import { applyAttemptToWrongNotes, shuffled, uncertainQuestions, unitStats, wrongToCard } from "../src/lib/quiz.ts";
import { englishDaysLeft, englishStatus, studySummary, weeklyBalance } from "../src/lib/planner.ts";
import { buildTodayQueue } from "../src/lib/queue.ts";
import { filterAnnotations, finalTotal, gradeVariance, missingToCards, ruleBasedGrade } from "../src/lib/grading.ts";
import { answersToCsv, parseQuestionsCsv, questionsToCsv, studyLogsToCsv, wrongNotesToCsv } from "../src/lib/csv.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

test("확신도: 애매·찍음 정답도 오답 노트 수집, 확실 정답이면 졸업", () => {
  let notes = applyAttemptToWrongNotes([], "q1", true, "2026-12-17T09:00:00", "vague");
  assert.equal(notes[0].uncertain, true);
  assert.equal(notes[0].graduated, false);
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-18T09:00:00", "guess");
  assert.equal(notes[0].graduated, false);
  // 배치 71: 확실 정답은 사다리를 오르고 마지막 칸을 넘겨야 졸업한다
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-19T09:00:00", "sure");
  assert.equal(notes[0].graduated, false);
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-22T09:00:00", "sure");
  assert.equal(notes[0].graduated, false);
  notes = applyAttemptToWrongNotes(notes, "q1", true, "2026-12-29T09:00:00", "sure");
  assert.equal(notes[0].graduated, true);
  // 틀리면 uncertain 해제 + wrongCount 증가
  notes = applyAttemptToWrongNotes(notes, "q1", false, "2026-12-20T09:00:00", "sure");
  assert.equal(notes[0].wrongCount, 1);
  assert.equal(notes[0].uncertain, false);
  const qs = [{ id: "q1" }, { id: "q2" }];
  assert.equal(uncertainQuestions(qs, applyAttemptToWrongNotes([], "q2", true, "2026-12-17", "vague")).length, 1);
});

test("단원별 정답률·분포와 무작위 셔플, 오답 카드 초안", () => {
  const questions = [
    { id: "q1", subject: "민법", unit: "물권", stem: "s1", choices: ["a","b","c","d","e"], answerIndex: 0, explanation: "해설" },
    { id: "q2", subject: "민법", unit: "물권", stem: "s2", choices: ["a","b","c","d","e"], answerIndex: 1 },
    { id: "q3", subject: "회계학", unit: "재무", stem: "s3", choices: ["a","b","c","d","e"], answerIndex: 2 },
  ];
  const attempts = [
    { id: "a1", questionId: "q1", subject: "민법", selected: 0, correct: true, at: "2026-12-17" },
    { id: "a2", questionId: "q2", subject: "민법", selected: 0, correct: false, at: "2026-12-17" },
  ];
  const rows = unitStats(questions, attempts);
  const mul = rows.find((r) => r.unit === "물권");
  assert.equal(mul.questions, 2); assert.equal(mul.accuracy, 50);
  assert.equal(rows.find((r) => r.unit === "재무").accuracy, null);
  assert.deepEqual(shuffled([1,2,3,4,5], 7), shuffled([1,2,3,4,5], 7));
  assert.deepEqual([...shuffled([1,2,3,4,5], 7)].sort(), [1,2,3,4,5]);
  const card = wrongToCard(questions[0]);
  assert.match(card.front, /민법·물권/); assert.match(card.back, /정답: 1\. a/);
});

test("주간 균형 시간대: 한국시간 새벽 활동이 전날로 밀리지 않음", () => {
  const s = seedState("2026-12-17");
  // 현지 시각 2026-12-17 00:30 (UTC로는 전날일 수 있음)
  s.attempts = [{ id: "a1", questionId: "q", subject: "민법", selected: 0, correct: true, at: new Date(2026, 11, 17, 0, 30).toISOString() }];
  s.answers = [];
  assert.equal(weeklyBalance(s, "2026-12-17").first, 1);
  assert.equal(weeklyBalance(s, "2026-12-24").first, 0);
});

test("공부 시간 집계와 영어 만료 임박", () => {
  const logs = [
    { id: "1", date: "2026-12-17", subject: "민법", minutes: 60 },
    { id: "2", date: "2026-12-16", subject: "감정평가이론", minutes: 40 },
    { id: "3", date: "2026-11-01", subject: "민법", minutes: 999 },
    { id: "4", date: "2026-12-17", subject: "민법", minutes: -5 },
  ];
  const sum = studySummary(logs, "2026-12-17", 90);
  assert.equal(sum.todayMinutes, 60); assert.equal(sum.weekMinutes, 100);
  assert.equal(sum.monthMinutes, 100); assert.equal(sum.todayRate, 67);
  assert.equal(sum.bySubject[0].subject, "민법");
  const s = seedState("2026-12-17");
  s.englishScore = { test: "TOEIC", score: 800, target: 750, expiresAt: "2027-02-01" };
  assert.equal(englishDaysLeft(s, "2026-12-17"), 46);
  assert.match(englishStatus(s, "2026-12-17"), /46일/);
});

test("오늘 큐: 예상 시간·이월·영어 만료·백업 오래됨 과제", () => {
  const s = seedState("2026-12-17");
  s.completions = { "2026-12-16": ["essay-1"] };
  s.englishScore = { score: 800, expiresAt: "2027-01-10" };
  s.lastBackupAt = "2026-11-20T09:00:00";
  const queue = buildTodayQueue(s, "2026-12-17", { wrongCount: 3, dueCardCount: 5 });
  assert.ok(queue.every((t) => t.minutes > 0));
  assert.equal(queue.find((t) => t.id === "quiz-10").carriedOver, true);
  assert.equal(queue.find((t) => t.id === "essay-1").carriedOver, undefined);
  assert.ok(queue.some((t) => t.id === "english-expiry" && t.tab === "stats"));
  assert.ok(queue.some((t) => t.id === "backup-due" && t.tab === "backup"));
  const fresh = seedState("2026-12-17");
  fresh.lastBackupAt = "2026-12-16T09:00:00";
  const q2 = buildTodayQueue(fresh, "2026-12-17", { wrongCount: 0, dueCardCount: 0 });
  assert.equal(q2.some((t) => t.id === "backup-due"), false);
});

test("첨삭 필터·점수 조정·재채점 편차·빠진 쟁점 카드", () => {
  const s = seedState("2026-12-17");
  const grade = ruleBasedGrade(s.essays[0], "짧은 답안");
  assert.ok(filterAnnotations(grade.annotations, "deduction").length >= 1);
  assert.ok(filterAnnotations(grade.annotations, "law").every((a) => a.axis === "law"));
  assert.equal(filterAnnotations(grade.annotations, "all").length, grade.annotations.length);
  const adjusted = { ...grade, items: grade.items.map((i, idx) => idx === 0 ? { ...i, adjustedScore: i.maxScore } : i) };
  assert.ok(finalTotal(adjusted) >= grade.total);
  const other = { ...grade, total: grade.total + 3, items: grade.items.map((i, idx) => idx === 0 ? { ...i, score: i.score + 3 } : i) };
  const v = gradeVariance(grade, other);
  assert.equal(v.totalDiff, 3); assert.equal(v.maxItemDiff, 3);
  const cards = missingToCards(grade);
  assert.ok(cards.length >= 1 && cards[0].front.includes("빠뜨리기 쉬운"));
});

test("CSV 확장: 오답·답안·공부기록·단원 연도 왕복", () => {
  const s = seedState("2026-12-17");
  s.questions[0] = { ...s.questions[0], unit: "대리", year: 2025, difficulty: "중" };
  const csv = questionsToCsv([s.questions[0]]);
  const back = parseQuestionsCsv(csv, () => "new1", "2026-12-17T00:00:00Z");
  assert.equal(back.items[0].unit, "대리"); assert.equal(back.items[0].year, 2025);
  assert.match(wrongNotesToCsv(s.questions, [{ questionId: s.questions[0].id, wrongCount: 2, lastWrongAt: "2026-12-17", graduated: false, reason: "개념 부족" }]), /개념 부족/);
  assert.match(answersToCsv(s.answers, () => "문항"), /문항/);
  assert.match(studyLogsToCsv([{ id: "1", date: "2026-12-17", subject: "민법", minutes: 60 }]), /민법,60|민법.*60/);
});

test("손상 백업 정규화: 깨진 채점·사용량·조문이 화면을 무너뜨리지 않음", () => {
  const s = seedState("2026-12-17");
  const raw = JSON.parse(exportState(s));
  raw.usage = [{ id: "u1", at: "2026-12-17", provider: "gemini", tokensIn: "많음", tokensOut: null }];
  raw.statutes = [{ id: "st1", lawName: "민법", body: "본문" }, { id: "st2" }];
  raw.answers = [{ id: "a1", essayId: "e1", text: "답안", createdAt: "2026-12-17",
    grade: { total: "x", items: [{ rubricId: "r1", name: "쟁점", axis: "law", score: 999, maxScore: 10, adjustedScore: -3, missingKeywords: ["키", 3] }],
      annotations: [{ paragraphIndex: 0, kind: "이상함", axis: "law", text: "첨삭", verdict: "rebut" }, { text: "" }] } }];
  raw.studyLogs = [{ id: "l1", date: "2026-12-17", subject: "민법", minutes: 99999 }, { id: "l2", date: "깨짐", minutes: 30 }];
  raw.lastBackupAt = "2026-12-01T00:00:00.000Z";
  const parsed = parseImportedState(JSON.stringify(raw));
  assert.equal(parsed.usage[0].tokensIn, 0);
  assert.equal(parsed.statutes.length, 1);
  assert.equal(parsed.answers[0].grade.items[0].score, 10);
  assert.equal(parsed.answers[0].grade.items[0].adjustedScore, 0);
  assert.equal(parsed.answers[0].grade.annotations.length, 1);
  assert.equal(parsed.answers[0].grade.annotations[0].verdict, "rebut");
  assert.equal(parsed.studyLogs.length, 1);
  assert.equal(parsed.studyLogs[0].minutes, 1440);
  assert.equal(parsed.lastBackupAt, "2026-12-01T00:00:00.000Z");
});
