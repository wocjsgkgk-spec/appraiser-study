import assert from "node:assert/strict";
import test from "node:test";
import {
  generateCalcProblem,
  gradeCalc,
  parseCalcInput,
} from "../src/lib/calc.ts";
import {
  clozeToCard,
  gradeCloze,
  makeCloze,
  normalizeClozeAnswer,
} from "../src/lib/cloze.ts";
import { seedState } from "../src/lib/seed.ts";
import { parseImportedState } from "../src/lib/store.ts";
import {
  answerVolume,
  formatClock,
  pickEssayMock,
  timerState,
} from "../src/lib/training.ts";

test("타이머: 경과·남은·초과·경고·진행률", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(65), "01:05");
  assert.equal(formatClock(3661), "1:01:01");
  assert.equal(formatClock(-30), "-00:30");

  const mid = timerState(3000, 1500);
  assert.equal(mid.remainingSeconds, 1500);
  assert.equal(mid.progress, 0.5);
  assert.equal(mid.finished, false);
  assert.equal(mid.warning, false);

  const warn = timerState(3000, 2800);
  assert.equal(warn.warning, true);
  assert.equal(warn.finished, false);

  const over = timerState(3000, 3120);
  assert.equal(over.finished, true);
  assert.equal(over.overtimeSeconds, 120);
  assert.equal(over.progress, 1);
});

test("답안 분량: 공백 제외 자수·권장 분량·분당 자수", () => {
  const v = answerVolume("가 나\n\n다라마", 30, 60);
  assert.equal(v.charsNoSpace, 5);
  assert.equal(v.paragraphs, 2);
  assert.equal(v.targetChars, 1200);
  assert.equal(v.charsPerMinute, 5);
  const short = answerVolume("짧음", 10);
  assert.equal(short.charsPerMinute, null);
});

test("2차 모의고사 출제: 과목별 1문항씩 균형", () => {
  const state = seedState("2026-12-17");
  const picked = pickEssayMock(state.essays, 7);
  assert.equal(picked.length, 3);
  assert.deepEqual(
    new Set(picked.map((e) => e.subject)),
    new Set(["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]),
  );
  // 결정적: 같은 seed면 같은 출제
  assert.deepEqual(
    pickEssayMock(state.essays, 7).map((e) => e.id),
    picked.map((e) => e.id),
  );
  assert.deepEqual(pickEssayMock([], 1), []);
});

test("법규 빈칸: 핵심어 빈칸 생성·채점·카드 변환", () => {
  const body =
    "감정평가사는 부동산 등의 적정한 가격 형성을 위하여 감정평가를 하며, 공시지가를 기준으로 토지의 가격을 산정한다. 손실보상은 정당보상의 원칙에 따른다.";
  const exercise = makeCloze(body, 4, 3);
  assert.equal(exercise.blanks.length, 4);
  assert.ok(exercise.maskedText.includes("____(1)"));
  for (const blank of exercise.blanks) {
    assert.ok(body.includes(blank.answer));
    assert.ok(!exercise.maskedText.includes(`____(${blank.index + 1})${blank.answer}`));
  }
  // 전부 맞히면 만점 (공백 차이 허용)
  const perfect = gradeCloze(
    exercise,
    exercise.blanks.map((b) => ` ${b.answer} `),
  );
  assert.equal(perfect.correct, 4);
  assert.deepEqual(perfect.wrongAnswers, []);
  // 하나 틀리면 틀린 핵심어 표시
  const inputs = exercise.blanks.map((b) => b.answer);
  inputs[0] = "엉뚱한답";
  const graded = gradeCloze(exercise, inputs);
  assert.equal(graded.correct, 3);
  assert.deepEqual(graded.wrongAnswers, [exercise.blanks[0].answer]);

  const card = clozeToCard("감정평가 및 감정평가사에 관한 법률", "제1조(목적)", exercise);
  assert.ok(card.front.includes("[빈칸]"));
  assert.ok(card.back.includes(exercise.blanks[0].answer));
  assert.equal(normalizeClozeAnswer(" 적정한 가격. "), "적정한가격");
  // 빈 본문은 빈칸 없음
  assert.equal(makeCloze("", 5, 1).blanks.length, 0);
});

test("계산 연습: 유형별 생성과 단계 채점, 틀린 단계 표시", () => {
  for (const kind of ["comparison", "official", "income", "cost"]) {
    const problem = generateCalcProblem(kind, 42);
    assert.equal(problem.kind, kind);
    assert.ok(problem.steps.length >= 3);
    assert.ok(problem.givens.length >= 4);
    // 기대값을 그대로 넣으면 전부 정답
    const perfect = gradeCalc(
      problem,
      problem.steps.map((s) => String(s.expected)),
    );
    assert.equal(perfect.correct, perfect.total, kind);
    assert.equal(perfect.firstWrong, -1);
    // 결정적 생성
    assert.deepEqual(generateCalcProblem(kind, 42), problem);
  }

  const problem = generateCalcProblem("income", 5);
  const inputs = problem.steps.map((s) => String(s.expected));
  inputs[1] = String(problem.steps[1].expected * 2); // 2단계 틀림
  const graded = gradeCalc(problem, inputs);
  assert.equal(graded.results[0], true);
  assert.equal(graded.results[1], false);
  assert.equal(graded.firstWrong, 1);

  // 허용 오차 1% 이내 정답, 미입력은 오답
  const within = gradeCalc(problem, [
    String(problem.steps[0].expected * 1.005),
    "",
    String(problem.steps[2].expected),
  ]);
  assert.equal(within.results[0], true);
  assert.equal(within.results[1], false);
  assert.equal(within.parsed[1], null);

  assert.equal(parseCalcInput("1,234만원"), 1234);
  assert.equal(parseCalcInput(" 2,500,000원/㎡ "), 2500000);
  assert.equal(parseCalcInput("모름"), null);
  assert.equal(parseCalcInput(""), null);
});

test("구버전 백업 호환: 신규 목록이 없어도 가져오기 가능", () => {
  const state = seedState("2026-12-17");
  const legacy = { ...state };
  delete legacy.mockExams;
  delete legacy.essayMocks;
  delete legacy.calcAttempts;
  delete legacy.clozeAttempts;
  const restored = parseImportedState(JSON.stringify(legacy));
  assert.deepEqual(restored.essayMocks, []);
  assert.deepEqual(restored.calcAttempts, []);
  assert.deepEqual(restored.clozeAttempts, []);
  assert.deepEqual(restored.mockExams, []);
  assert.equal(restored.essays.length, state.essays.length);
});
