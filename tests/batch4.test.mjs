import assert from "node:assert/strict";
import test from "node:test";
import { makeCloze, gradeCloze } from "../src/lib/cloze.ts";
import { parseEssayDraft, parseMockDraft, draftSavedLabel } from "../src/lib/draft.ts";
import { dailyActivityCounts, essayAverageRate, localDateKey } from "../src/lib/exam.ts";
import { normalizeAiGrade } from "../src/lib/grading.ts";
import { daysUntil, ddayLabel } from "../src/lib/queue.ts";
import { matchesQuery, searchAll } from "../src/lib/search.ts";
import { seedState } from "../src/lib/seed.ts";
import { cardsToTsv, exportState, parseImportedState } from "../src/lib/store.ts";
import { reviewCard } from "../src/lib/cards.ts";

test("빈칸: 공백 있는 숫자 표기(100분의 60)가 통째로 가려진다", () => {
  const body = "합격자는 총점의 100분의 60 이상을 얻어야 하며 과목별 100분의 40 미만이면 과락이다.";
  const ex = makeCloze(body, 5, 3);
  assert.ok(!ex.maskedText.includes("분의 60"), ex.maskedText);
  assert.ok(!/\d0(?![\d)])/.test(ex.maskedText.replace(/____\(\d+\)/g, "")), ex.maskedText);
});

test("빈칸 채점: 조사를 붙인 답도 정답으로 인정", () => {
  const ex = { maskedText: "", originalText: "", blanks: [{ index: 0, answer: "공시지가", start: 0 }] };
  assert.equal(gradeCloze(ex, ["공시지가를"]).correct, 1);
  assert.equal(gradeCloze(ex, ["공시지가"]).correct, 1);
  assert.equal(gradeCloze(ex, ["표준지"]).correct, 0);
});

test("임시저장 파싱: 깨진 값·빈 답안은 null", () => {
  assert.equal(parseEssayDraft(null), null);
  assert.equal(parseEssayDraft("{깨짐"), null);
  assert.equal(parseEssayDraft(JSON.stringify({ essayId: "e1", text: "  " })), null);
  assert.equal(parseEssayDraft(JSON.stringify({ essayId: "e1", text: "답안", savedAt: "2026-12-17T10:00:00" })).text, "답안");
  assert.equal(parseMockDraft(JSON.stringify({ essayIds: [], answers: {} })), null);
  assert.equal(parseMockDraft(JSON.stringify({ essayIds: ["a"], answers: { a: " " } })), null);
  const mock = parseMockDraft(JSON.stringify({ essayIds: ["a"], answers: { a: "답", b: 3 }, limitMinutes: -1 }));
  assert.equal(mock.answers.a, "답");
  assert.equal(mock.limitMinutes, 100);
  assert.equal(draftSavedLabel("깨진값"), "");
});

test("활동 집계: 현지 날짜 기준 (새벽 활동이 전날로 밀리지 않음)", () => {
  const local = new Date(2026, 11, 17, 1, 30); // 현지 12/17 새벽 1:30
  assert.equal(localDateKey(local.toISOString()), "2026-12-17");
  assert.equal(localDateKey("2026-12-17"), "2026-12-17");
  const s = seedState("2026-12-17");
  s.attempts = [{ id: "a", questionId: "q", subject: "민법", selected: 0, correct: true, at: local.toISOString() }];
  s.answers = []; s.completions = {}; s.calcAttempts = []; s.clozeAttempts = [];
  assert.equal(dailyActivityCounts(s).get("2026-12-17"), 1);
});

test("논술 평균 득점률: 배점 0 기록 제외, 없으면 null", () => {
  assert.equal(essayAverageRate([]), null);
  assert.equal(essayAverageRate([{ grade: { total: 0, maxTotal: 0 } }]), null);
  assert.equal(
    essayAverageRate([{ grade: { total: 30, maxTotal: 50 } }, { grade: { total: 40, maxTotal: 50 } }]),
    70,
  );
});

test("AI 채점 정규화: NaN 점수·범위 밖 문단 번호 방어", () => {
  const essay = {
    id: "e", subject: "감정평가이론", title: "t", prompt: "p", source: "user", createdAt: "",
    rubric: [{ id: "r1", name: "쟁점", maxScore: 10, axis: "ai", keywords: [] }],
  };
  const grade = normalizeAiGrade(
    { items: [{ rubricId: "r1", score: Number.NaN, reason: "x" }],
      annotations: [{ paragraphIndex: 99.7, kind: "good", axis: "ai", text: "좋음", scoreImpact: Number.POSITIVE_INFINITY }] },
    essay, "test",
  );
  assert.equal(grade.items[0].score, 0);
  assert.ok(Number.isFinite(grade.total));
  assert.equal(grade.annotations[0].paragraphIndex, 99);
  assert.equal(grade.annotations[0].scoreImpact, 0);
});

test("가져오기 정규화: 깨진 항목·중복 id·잘못된 completions 걸러내기", () => {
  const s = seedState("2026-12-17");
  const raw = JSON.parse(exportState(s));
  raw.questions.push(null, { id: raw.questions[0].id, stem: "중복", choices: [], answerIndex: 99 });
  raw.completions = { "2026-12-17": ["a", 3], "2026-12-16": "깨짐" };
  raw.cards[0].fsrs = { stability: "깨짐", difficulty: 1, state: 9, lapses: 0 };
  raw.examDates = { first: "2027-05-01", second: "깨짐" };
  const parsed = parseImportedState(JSON.stringify(raw));
  assert.equal(parsed.questions.filter((q) => q.id === raw.questions[0].id).length, 1);
  assert.deepEqual(parsed.completions, { "2026-12-17": ["a"] });
  assert.equal(parsed.cards[0].fsrs, undefined);
  assert.equal(parsed.examDates.first, "2027-05-01");
  assert.equal(parsed.examDates.second, undefined);
});

test("D-day 계산", () => {
  assert.equal(daysUntil("2026-12-25", "2026-12-17"), 8);
  assert.equal(daysUntil("2026-12-17", "2026-12-17"), 0);
  assert.equal(daysUntil("2026-12-10", "2026-12-17"), -7);
  assert.equal(daysUntil(undefined, "2026-12-17"), null);
  assert.equal(ddayLabel(8), "D-8");
  assert.equal(ddayLabel(0), "D-Day");
  assert.equal(ddayLabel(null), "시험일 미설정");
});

test("초성 혼합 검색과 결과 제한", () => {
  assert.equal(matchesQuery("감정평가 이론", "감ㅈㅍㄱ"), true);
  assert.equal(matchesQuery("감정평가 이론", "ㄱㅈㅍㄱ"), true);
  assert.equal(matchesQuery("민법 총칙", "감ㅈ"), false);
  const s = seedState("2026-12-17");
  assert.ok(searchAll(s, "감정평가", 2).length <= 2);
});

test("카드 TSV 내보내기: 탭·줄바꿈 정리", () => {
  const tsv = cardsToTsv([{ id: "1", front: "앞\t면", back: "뒷\n면", kind: "용어", intervalDays: 1, dueDate: "2026-12-17", reviews: 0, createdAt: "" }]);
  assert.equal(tsv, "앞 면\t뒷 면\t용어");
});

test("FSRS: 깨진 상태 카드도 복습 가능", () => {
  const card = {
    id: "c", front: "f", back: "b", kind: "용어", intervalDays: 1,
    dueDate: "2026-12-17", reviews: 3, createdAt: "",
    fsrs: { stability: Number.NaN, difficulty: 5, state: 9, lapses: 0 },
  };
  const next = reviewCard(card, "known", "2026-12-17");
  assert.ok(next.dueDate > "2026-12-17");
  assert.equal(next.reviews, 4);
});
