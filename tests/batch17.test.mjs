import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMilestones, daysUntilDate, dueReminders, isValidDateKey,
  nextMilestone, remainingPlan, scheduleIssues, studyPhase,
} from "../src/lib/schedule.ts";
import { buildTodayQueue, daysUntil } from "../src/lib/queue.ts";
import { buildExamCalendar } from "../src/lib/bundle.ts";
import { parseImportedState } from "../src/lib/store.ts";
import { buildJarvisSummary, summaryToMarkdown } from "../src/lib/summary.ts";
import { seedState } from "../src/lib/seed.ts";

const EXAM = {
  applyStart: "2027-02-01", applyEnd: "2027-02-05",
  first: "2027-04-03", second: "2027-07-03",
  milestones: [
    { id: "m1", label: "1차 합격자 발표", date: "2027-05-01" },
    { id: "m2", label: "영어 성적 제출", date: "2027-01-20", done: true },
  ],
};

test("날짜 검증: 존재하지 않는 날짜는 버린다", () => {
  assert.equal(isValidDateKey("2027-02-30"), false);
  assert.equal(isValidDateKey("2027-02-28"), true);
  assert.equal(daysUntilDate("2027-02-30", "2027-01-01"), null);
  assert.equal(daysUntil("2027-02-30", "2027-01-01"), null);
  assert.equal(daysUntilDate("2027-04-03", "2027-04-03"), 0);
  assert.equal(daysUntilDate("2027-04-02", "2027-04-03"), -1);
});

test("마일스톤 타임라인: 접수 기간·순서·상태", () => {
  const list = buildMilestones(EXAM, "2027-02-03");
  assert.deepEqual(list.map((m) => m.label),
    ["영어 성적 제출", "원서 접수", "1차 시험", "1차 합격자 발표", "2차 시험"]);
  const apply = list.find((m) => m.kind === "apply");
  assert.equal(apply.status, "ongoing");
  assert.equal(apply.endDate, "2027-02-05");
  assert.equal(buildMilestones(EXAM, "2027-02-06").find((m) => m.kind === "apply").status, "past");
  assert.equal(buildMilestones(EXAM, "2027-04-03").find((m) => m.kind === "first").status, "today");
});

test("다음 일정: 완료한 사용자 일정은 건너뛴다", () => {
  assert.equal(nextMilestone(EXAM, "2026-12-18").label, "원서 접수");
  assert.equal(nextMilestone(EXAM, "2027-02-03").label, "원서 접수");
  assert.equal(nextMilestone(EXAM, "2027-04-04").label, "1차 합격자 발표");
  assert.equal(nextMilestone(EXAM, "2027-07-04"), null);
  assert.equal(nextMilestone(undefined, "2027-01-01"), null);
});

test("알림 기준일: 기준 안 미완료 일정만", () => {
  assert.deepEqual(dueReminders(EXAM, "2027-01-26", 7).map((m) => m.label), ["원서 접수"]);
  assert.deepEqual(dueReminders(EXAM, "2027-01-26", 3), []);
  assert.deepEqual(dueReminders(EXAM, "2027-02-03", 7).map((m) => m.label), ["원서 접수"]);
});

test("학습 구간과 남은 기간 역산 (1차·2차 동일 비중)", () => {
  assert.match(studyPhase(EXAM, "2026-12-18").label, /심화|기초/);
  assert.equal(studyPhase(EXAM, "2027-04-01").label, "시험 직전");
  assert.equal(studyPhase(EXAM, "2027-04-04").weeksLeft, Math.ceil(90 / 7));
  assert.equal(studyPhase({}, "2027-01-01"), null);
  const state = { ...seedState("2027-03-06"), examDates: EXAM, studyGoals: { weeklyFirst: 70, weeklySecond: 7 } };
  const plan = remainingPlan(state, "2027-03-06"); // 1차까지 28일 = 4주
  assert.deepEqual([plan.weeksLeft, plan.firstTotal, plan.secondTotal], [4, 280, 28]);
});

test("일정 날짜 순서 검증", () => {
  assert.deepEqual(scheduleIssues(EXAM), []);
  assert.equal(scheduleIssues({ applyStart: "2027-02-05", applyEnd: "2027-02-01" }).length, 1);
  assert.equal(scheduleIssues({ first: "2027-07-03", second: "2027-04-03" }).length, 1);
  assert.match(scheduleIssues({ first: "2027-02-30" })[0], /존재하지 않는/);
});

test("오늘 큐: 기준일 안 일정이 맨 위에 올라온다", () => {
  const state = { ...seedState("2027-01-26"), examDates: { ...EXAM, remindDays: 7 } };
  const queue = buildTodayQueue(state, "2027-01-26", { wrongCount: 0, dueCardCount: 0 });
  assert.equal(queue[0].id, "milestone-apply");
  assert.match(queue[0].title, /원서 접수 D-6/);
  const far = buildTodayQueue(
    { ...state, examDates: { ...EXAM, remindDays: 3 } },
    "2027-01-26", { wrongCount: 0, dueCardCount: 0 });
  assert.equal(far.some((t) => t.id.startsWith("milestone-")), false);
});

test("캘린더 .ics: 접수 기간·사용자 일정 포함, 완료 제외", () => {
  const ics = buildExamCalendar(EXAM);
  assert.match(ics, /원서 접수/);
  assert.match(ics, /1차 합격자 발표/);
  assert.doesNotMatch(ics, /영어 성적 제출/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270201/);
  assert.match(ics, /DTEND;VALUE=DATE:20270206/); // 종료일 다음 날(종일 일정 규칙)
  assert.equal(buildExamCalendar({}), null);
});

test("백업 정규화: 일정 확장 필드 유지·깨진 항목 제거", () => {
  const base = seedState("2026-12-18");
  const raw = JSON.stringify({
    ...base,
    examDates: {
      ...EXAM, remindDays: 14,
      milestones: [...EXAM.milestones, { id: "bad", label: "", date: "2027-01-01" }, { id: "bad2", label: "x", date: "nope" }],
    },
  });
  const parsed = parseImportedState(raw);
  assert.equal(parsed.examDates.applyStart, "2027-02-01");
  assert.equal(parsed.examDates.remindDays, 14);
  assert.deepEqual(parsed.examDates.milestones.map((m) => m.id), ["m1", "m2"]);
  const badRemind = parseImportedState(JSON.stringify({ ...base, examDates: { first: "2027-04-03", remindDays: 99 } }));
  assert.equal(badRemind.examDates.remindDays, undefined);
});

test("요약 내보내기: 다음 일정·학습 구간 포함", () => {
  const state = { ...seedState("2026-12-18"), examDates: EXAM };
  const summary = buildJarvisSummary(state, "2026-12-18", "2026-12-18T00:00:00Z");
  assert.equal(summary.nextMilestone.label, "원서 접수");
  assert.ok(summary.studyPhase);
  assert.match(summaryToMarkdown(summary), /다음 일정: 원서 접수 2027-02-01/);
});
