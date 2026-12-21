import assert from "node:assert/strict";
import test from "node:test";
import {
  balanceGauge,
  buildDailyMissions,
  cockpitSummary,
  createPomodoro,
  formatPomodoroClock,
  isPomodoroComplete,
  missionProgress,
  normalizePomodoro,
  pausePomodoro,
  pomodoroProgress,
  pomodoroRemainingSeconds,
  pomodoroStudyLog,
  radarPoints,
  radarPolygonPoints,
  resetPomodoro,
  startPomodoro,
  toggleMissionCompletion,
  weaknessRadar,
} from "../src/lib/cockpit.ts";
import { seedState } from "../src/lib/seed.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";

const TODAY = "2026-12-21";

test("콕핏: 다음 일정·연속 학습·균형·대기 수를 한 번에 요약", () => {
  const state = seedState(TODAY);
  state.examDates = { first: "2027-04-03", second: "2027-07-03" };
  state.attempts = [
    { id: "a1", questionId: "q1", subject: "민법", selected: 0, correct: true, at: `${TODAY}T09:00:00` },
    { id: "a2", questionId: "q2", subject: "민법", selected: 1, correct: false, at: "2026-12-20T09:00:00" },
  ];
  state.studyLogs = [{ id: "l1", date: TODAY, subject: "민법", minutes: 25 }];
  const c = cockpitSummary(state, TODAY);
  assert.equal(c.next.label, "1차 시험");
  assert.equal(c.next.daysLeft, 103);
  assert.equal(c.streak, 2);
  assert.equal(c.todayStudyMinutes, 25);
  assert.equal(c.balance.first, 2);
});

test("균형 게이지: 기록 없으면 중립, 한쪽만 하면 그쪽으로 기운다", () => {
  const empty = seedState(TODAY);
  empty.attempts = [];
  empty.answers = [];
  const neutral = balanceGauge(empty, TODAY);
  assert.equal(neutral.firstShare, 50);
  assert.match(neutral.label, /판단할 수 없습니다/);

  const state = seedState(TODAY);
  state.answers = [];
  state.attempts = Array.from({ length: 35 }, (_, i) => ({
    id: `a${i}`, questionId: "q1", subject: "민법", selected: 0, correct: true, at: `${TODAY}T09:00:00`,
  }));
  const gauge = balanceGauge(state, TODAY);
  assert.equal(gauge.firstRate, 50);
  assert.equal(gauge.secondRate, 0);
  assert.equal(gauge.firstShare, 100);
  assert.match(gauge.label, /2차 답안이 뒤처져/);
});

test("오늘의 미션: 1차·2차를 함께 두고 기록으로 자동 완료", () => {
  const state = seedState(TODAY);
  state.wrongNotes = [{ questionId: state.questions[0].id, wrongCount: 1, lastWrongAt: TODAY, graduated: false }];
  state.answers = [{ id: "ans1", essayId: state.essays[0]?.id ?? "e1", text: "답안", createdAt: `${TODAY}T10:00:00` }];
  state.calcAttempts = [{ id: "c1", at: `${TODAY}T11:00:00`, kind: "comparison", correctSteps: 1, totalSteps: 1, firstWrongStep: -1 }];
  const missions = buildDailyMissions(state, TODAY);
  assert.ok(missions.length >= 3 && missions.length <= 5);
  assert.ok(missions.some((m) => m.side === "1차"));
  assert.ok(missions.some((m) => m.side === "2차"));
  const essay = missions.find((m) => m.id === "mission-essay");
  assert.equal(essay.done, true);
  assert.equal(essay.autoDone, true);
  assert.equal(missions.find((m) => m.id === "mission-calc").done, true);
  assert.equal(missions.find((m) => m.id === "mission-wrong").done, false);
  const progress = missionProgress(missions);
  assert.equal(progress.total, missions.length);
  assert.ok(progress.done >= 2);
});

test("오늘의 미션: 수동 체크 저장·해제와 원본 불변", () => {
  const before = { [TODAY]: ["mission-cards"] };
  const checked = toggleMissionCompletion(before, TODAY, "mission-quiz", true);
  assert.deepEqual(checked[TODAY].sort(), ["mission-cards", "mission-quiz"]);
  assert.deepEqual(before[TODAY], ["mission-cards"]);
  const unchecked = toggleMissionCompletion(checked, TODAY, "mission-cards", false);
  assert.deepEqual(unchecked[TODAY], ["mission-quiz"]);
  const state = seedState(TODAY);
  state.missionCompletions = { [TODAY]: ["mission-essay"] };
  assert.equal(buildDailyMissions(state, TODAY).find((m) => m.id === "mission-essay").done, true);
});

test("미션 체크 백업 호환: 구버전은 빈 기록, 새 기록은 왕복 유지·정규화", () => {
  const state = seedState(TODAY);
  const old = JSON.parse(exportState(state));
  delete old.missionCompletions;
  assert.deepEqual(parseImportedState(JSON.stringify(old)).missionCompletions, {});

  state.missionCompletions = { [TODAY]: ["mission-essay", "mission-essay", 42], "bad-date": ["x"] };
  const restored = parseImportedState(exportState(state));
  assert.deepEqual(restored.missionCompletions, { [TODAY]: ["mission-essay"] });
});

test("집중 타이머: 시작·일시정지·리셋·완료와 공부 기록 변환", () => {
  const t0 = 1_700_000_000_000;
  const created = createPomodoro(25, "민법");
  assert.equal(pomodoroRemainingSeconds(created, t0), 25 * 60);
  assert.equal(formatPomodoroClock(25 * 60), "25:00");

  const running = startPomodoro(created, t0);
  assert.equal(pomodoroRemainingSeconds(running, t0 + 60_000), 24 * 60);
  assert.ok(Math.abs(pomodoroProgress(running, t0 + 60_000) - 60 / 1500) < 0.001);

  const paused = pausePomodoro(running, t0 + 60_000);
  assert.equal(paused.running, false);
  assert.equal(pomodoroRemainingSeconds(paused, t0 + 999_000), 24 * 60);

  const resumed = startPomodoro(paused, t0 + 120_000);
  assert.equal(isPomodoroComplete(resumed, t0 + 120_000 + 24 * 60_000), true);
  assert.deepEqual(pomodoroStudyLog(resumed, TODAY, "log1"), {
    id: "log1", date: TODAY, subject: "민법", minutes: 25, memo: "집중 타이머 25분 완료",
  });
  assert.equal(pomodoroRemainingSeconds(resetPomodoro(resumed), t0), 25 * 60);
  assert.equal(createPomodoro(50).durationMinutes, 50);
});

test("집중 타이머: 저장값 정규화(깨진 값·범위 초과 방어)", () => {
  assert.equal(normalizePomodoro(null).durationMinutes, 25);
  assert.equal(normalizePomodoro("x").running, false);
  const restored = normalizePomodoro({
    durationMinutes: 50, subject: "감정평가실무", running: true,
    endsAt: 1_700_000_000_000, remainingSeconds: 99999,
  });
  assert.equal(restored.durationMinutes, 50);
  assert.equal(restored.running, true);
  assert.equal(restored.remainingSeconds, 50 * 60);
  // endsAt 없는 실행 상태는 일시정지로 되돌린다
  assert.equal(normalizePomodoro({ durationMinutes: 25, running: true, remainingSeconds: 100 }).running, false);
});

test("약점 레이더: 표본 부족이면 단정하지 않고, 충분하면 가장 낮은 축을 짚는다", () => {
  const empty = seedState(TODAY);
  empty.attempts = [];
  empty.answers = [];
  const lacking = weaknessRadar(empty);
  assert.equal(lacking.axes.length, 8);
  assert.equal(lacking.weakest, null);
  assert.match(lacking.note, /단정할 수 없습니다/);
  assert.equal(lacking.insufficientLabels.length, 8);

  const state = seedState(TODAY);
  state.attempts = [
    ...Array.from({ length: 5 }, (_, i) => ({
      id: `m${i}`, questionId: "q1", subject: "민법", selected: 0, correct: i === 0, at: `${TODAY}T09:00:00`,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      id: `e${i}`, questionId: "q2", subject: "경제학원론", selected: 0, correct: true, at: `${TODAY}T09:00:00`,
    })),
  ];
  state.answers = [];
  const radar = weaknessRadar(state);
  assert.equal(radar.weakest.label, "민법");
  assert.equal(radar.weakest.value, 20);
  assert.match(radar.note, /표본이 부족해/);
  // 2차 축은 기록 없음(null)으로 남는다
  assert.equal(radar.axes.find((a) => a.side === "2차").value, null);
});

test("약점 레이더: 2차 득점률은 조정 점수를 반영", () => {
  const state = seedState(TODAY);
  state.attempts = [];
  state.essays = [{ id: "e1", subject: "감정평가실무", title: "t", prompt: "", rubric: [], source: "user", createdAt: "" }];
  const graded = (id) => ({
    id, essayId: "e1", text: "답안", createdAt: `${TODAY}T10:00:00`,
    grade: {
      total: 4, maxTotal: 10, summary: "", provider: "rule-based", referenceOnly: true,
      gradedAt: `${TODAY}T10:00:00`, annotations: [],
      items: [{ rubricId: "r1", name: "쟁점", axis: "law", score: 4, maxScore: 10, reason: "", missingKeywords: [], adjustedScore: 8 }],
    },
  });
  state.answers = [graded("a1"), graded("a2")];
  const axis = weaknessRadar(state).axes.find((a) => a.label === "감정평가실무");
  assert.equal(axis.value, 80);
  assert.equal(axis.sufficient, true);
});

test("레이더 좌표: 100%는 반경 끝, null·0은 중심, 범위 밖은 자른다", () => {
  const points = radarPoints([100, 0, null, 200], 100, 100, 50);
  assert.deepEqual(points[0], { x: 100, y: 50 }); // 첫 축은 위쪽
  assert.deepEqual(points[1], { x: 100, y: 100 });
  assert.deepEqual(points[2], { x: 100, y: 100 });
  assert.equal(radarPolygonPoints([], 0, 0, 10), "");
  assert.equal(radarPolygonPoints([100, 100, 100], 0, 0, 10).split(" ").length, 3);
});
