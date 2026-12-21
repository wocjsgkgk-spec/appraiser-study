import assert from "node:assert/strict";
import test from "node:test";
import {
  addDaysKey, normalizePlanChecks, planMarkdown, reviewForecast,
  togglePlanCheck, weeklyPace, weeklyPlan, weekdayLabel,
} from "../src/lib/batch24.ts";
import { parseImportedState, exportState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";

const today = "2026-12-21"; // 월요일

test("날짜 더하기와 요일", () => {
  assert.equal(addDaysKey(today, 7), "2026-12-28");
  assert.equal(addDaysKey("2026-12-31", 1), "2027-01-01");
  assert.equal(weekdayLabel(today), "월");
});

test("복습 예보: 지난 기한은 오늘로 합친다", () => {
  const state = seedState(today);
  state.cards = [
    { id: "a", front: "가", back: "나", kind: "개념", intervalDays: 1, dueDate: "2026-12-19", reviews: 0, createdAt: today },
    { id: "b", front: "다", back: "라", kind: "개념", intervalDays: 1, dueDate: today, reviews: 0, createdAt: today },
    { id: "c", front: "마", back: "바", kind: "개념", intervalDays: 3, dueDate: "2026-12-24", reviews: 0, createdAt: today },
    { id: "d", front: "사", back: "아", kind: "개념", intervalDays: 9, dueDate: "2027-01-05", reviews: 0, createdAt: today },
  ];
  const forecast = reviewForecast(state, today);
  assert.equal(forecast.length, 7);
  assert.equal(forecast[0].count, 2);
  assert.equal(forecast[3].count, 1);
});

test("7일 계획: 매일 1차·2차 같은 비중, 약한 과목 우선", () => {
  const state = seedState(today);
  state.attempts = [
    { id: "1", questionId: "q1", subject: "회계학", selected: 0, correct: false, at: `${today}T09:00:00` },
    { id: "2", questionId: "q2", subject: "민법", selected: 0, correct: true, at: `${today}T09:00:00` },
  ];
  const plan = weeklyPlan(state, today);
  assert.equal(plan.length, 7);
  assert.equal(plan[0].isToday, true);
  assert.equal(plan[0].firstSubject, "회계학");
  for (const day of plan) {
    assert.match(day.firstTask, /문항/);
    assert.match(day.secondTask, /답안/);
    assert.ok(day.targetMinutes >= 30);
  }
});

test("주간 페이스: 기록 없으면 표본 쌓기, 뒤처진 쪽 표시", () => {
  const empty = seedState(today);
  empty.attempts = []; empty.answers = []; empty.studyLogs = [];
  assert.match(weeklyPace(empty, today).verdict, /표본/);
  const state = seedState(today);
  state.attempts = Array.from({ length: 70 }, (_, i) => ({
    id: String(i), questionId: "q", subject: "민법", selected: 0, correct: true, at: `${today}T09:00:00`,
  }));
  state.answers = [];
  const pace = weeklyPace(state, today);
  assert.equal(pace.firstRate, 100);
  assert.match(pace.verdict, /2차/);
});

test("계획표 마크다운과 체크 토글·정규화·백업 왕복", () => {
  const state = seedState(today);
  const md = planMarkdown(weeklyPlan(state, today), weeklyPace(state, today));
  assert.match(md, /7일 학습 계획표/);
  assert.match(md, /2026-12-21 \(월\) 오늘/);
  let checks = togglePlanCheck(undefined, today, "first", true);
  assert.deepEqual(checks[today], ["first"]);
  checks = togglePlanCheck(checks, today, "first", false);
  assert.deepEqual(checks[today], []);
  assert.deepEqual(normalizePlanChecks({ [today]: ["first", "first", 3], bad: ["x"] }), { [today]: ["first"] });
  state.planChecks = { [today]: ["first", "second"] };
  const restored = parseImportedState(exportState(state));
  assert.deepEqual(restored.planChecks, { [today]: ["first", "second"] });
  const legacy = JSON.parse(exportState(state));
  delete legacy.planChecks;
  assert.deepEqual(parseImportedState(JSON.stringify(legacy)).planChecks, {});
});
