import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  calcKindStats,
  focusPillMode,
  parseCalcDraft,
  serializeCalcDraft,
  weakestCalcKind,
} from "../src/lib/batch41.ts";
import {
  mergePublicPack,
  publicCards,
  publicEssays,
  publicPackDistribution,
  publicQuestions,
} from "../src/lib/publicData.ts";
import { seedState } from "../src/lib/seed.ts";

const KINDS = ["comparison", "official", "income", "cost"];

test("계산 유형별 정답률: 기록 없는 유형은 단정하지 않는다", () => {
  const stats = calcKindStats(
    [
      { kind: "income", correctSteps: 3, totalSteps: 4 },
      { kind: "income", correctSteps: 1, totalSteps: 4 },
      { kind: "cost", correctSteps: 4, totalSteps: 4 },
    ],
    KINDS,
  );
  const income = stats.find((s) => s.kind === "income");
  assert.equal(income.attempts, 2);
  assert.equal(income.rate, 50);
  assert.equal(stats.find((s) => s.kind === "comparison").rate, null);
  assert.equal(weakestCalcKind(stats), "income");
  assert.equal(weakestCalcKind(calcKindStats([], KINDS)), "comparison");
  // 표본 1문제짜리 낮은 정답률은 기록이 쌓인 유형보다 뒤로 둔다.
  const thin = calcKindStats(
    [
      { kind: "cost", correctSteps: 0, totalSteps: 4 },
      { kind: "income", correctSteps: 2, totalSteps: 4 },
      { kind: "income", correctSteps: 2, totalSteps: 4 },
    ],
    KINDS,
  );
  assert.equal(weakestCalcKind(thin), "income");
});

test("계산 초안: 입력 있는 초안만 복원하고 깨진·오래된 초안은 버린다", () => {
  const now = Date.now();
  const raw = serializeCalcDraft({ kind: "income", seed: 42, inputs: ["100", ""], savedAt: now });
  const parsed = parseCalcDraft(raw, now);
  assert.equal(parsed.kind, "income");
  assert.deepEqual(parsed.inputs, ["100", ""]);
  assert.equal(parseCalcDraft(serializeCalcDraft({ kind: "income", seed: 1, inputs: ["", ""], savedAt: now }), now), null);
  assert.equal(parseCalcDraft("{깨진 json", now), null);
  assert.equal(parseCalcDraft(raw, now + 8 * 24 * 60 * 60 * 1000), null);
  assert.equal(parseCalcDraft(JSON.stringify({ kind: "hack", seed: 1, inputs: ["1"], savedAt: now }), now), null);
});

test("타이머 표시: 유휴는 가장자리 탭, 실행·열림은 알약", () => {
  assert.equal(focusPillMode(false, false), "edge");
  assert.equal(focusPillMode(true, false), "pill");
  assert.equal(focusPillMode(false, true), "pill");
});

test("자료 팩 확장: 카드 104·연습 94·논술 18, 과목 균형과 축 분리", () => {
  assert.equal(publicCards("2026-12-23").length, 498);
  assert.equal(publicQuestions().length, 462);
  assert.equal(publicEssays().length, 81);
  const dist = publicPackDistribution();
  for (const kind of ["민법", "경제학원론", "부동산학원론", "감정평가관계법규", "회계학"]) {
    assert.equal(dist.cardsByKind[kind], 86, kind);
  }
  assert.equal(dist.questionsBySubject["민법"], 95);
  assert.equal(dist.questionsBySubject["경제학원론"], 90);
  assert.equal(dist.questionsBySubject["부동산학원론"], 90);
  assert.equal(dist.questionsBySubject["회계학"], 93);
  assert.equal(dist.questionsBySubject["감정평가관계법규"], 94);
  for (const subject of ["감정평가실무", "감정평가이론", "감정평가 및 보상법규"]) {
    assert.equal(dist.essaysBySubject[subject], 27, subject);
  }
  for (const essay of publicEssays()) {
    assert.ok(essay.rubric.some((r) => r.axis === "law"), essay.id);
    assert.ok(essay.rubric.some((r) => r.axis === "ai"), essay.id);
    assert.equal(essay.rubric.reduce((s, r) => s + r.maxScore, 0), 30, essay.id);
  }
  // 신규 연습 문제 정답 위치 분산(2번 편중 방지)
  const fresh = publicQuestions().slice(-326, -318); // 배치 41 신규분
  assert.ok(fresh.every((q) => q.stem.startsWith("[연습용]")));
  assert.ok(new Set(fresh.map((q) => q.answerIndex)).size >= 4);
});

test("자료 팩 병합 멱등: 재실행해도 중복 없고 복습 기록 보존", () => {
  const seed = seedState("2026-12-23");
  const once = mergePublicPack(seed, "2026-12-23").state;
  const reviewed = {
    ...once,
    cards: once.cards.map((c, i) => (i === 0 ? { ...c, reviews: 3 } : c)),
  };
  const twice = mergePublicPack(reviewed, "2026-12-23").state;
  assert.equal(twice.cards.length, once.cards.length);
  assert.equal(twice.questions.length, once.questions.length);
  assert.equal(twice.essays.length, once.essays.length);
  assert.equal(twice.cards[0].reviews, 3);
});

test("화면 구조: 계산 단계 행·등록/성적 접이식·이모지 아이콘 제거", () => {
  const calc = readFileSync(new URL("../src/components/CalcTab.tsx", import.meta.url), "utf8");
  assert.match(calc, /calc-step/);
  assert.doesNotMatch(calc, /#eaf6ec|#fdecea/);
  assert.match(calc, /CALC_DRAFT_KEY/);
  assert.match(calc, /약한 유형/);
  const cards = readFileSync(new URL("../src/components/CardsTab.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(cards, /🔊/);
  assert.match(cards, /<details className="today-group" open=\{Boolean\(restoredForm\)\}>\s*<summary>\s*<span>카드 등록<\/span>/); // 배치 73: 초안 복원 시 펼침
  const quiz = readFileSync(new URL("../src/components/QuizTab.tsx", import.meta.url), "utf8");
  assert.match(quiz, /과목·단원별 정답률/);
  const timer = readFileSync(new URL("../src/components/FocusTimer.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(timer, /◷/);
  assert.match(timer, /focusPillMode/);
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.calc-step\.correct\{[^}]*var\(--good-soft\)/);
  assert.match(css, /\.focus-timer\.mode-edge/);
  assert.match(css, /\.plan-task\{display:flex;align-items:center;gap:8px;min-height:44px/);
});
