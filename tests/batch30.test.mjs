import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  groupStatutesByLaw, isValidDateKey, parseFirstMockDraft,
  resumableMockQuestions, serializeFirstMockDraft, sourceUrlLabel,
} from "../src/lib/batch30.ts";
import { localDateKey } from "../src/lib/exam.ts";
import { gradeVariance } from "../src/lib/grading.ts";
import { finalGradeTotal } from "../src/lib/score.ts";
import { exportState, parseImportedState } from "../src/lib/store.ts";
import { seedState } from "../src/lib/seed.ts";
import {
  mergePublicPack, publicCards, publicEssays, publicPackStatus,
  publicQuestions, publicStatutes,
} from "../src/lib/publicData.ts";

const TODAY = "2026-12-22";

test("날짜 키: 실제 달력에 있는 날짜만 인정한다", () => {
  assert.equal(isValidDateKey("2026-12-22"), true);
  assert.equal(isValidDateKey("2024-02-29"), true);
  assert.equal(isValidDateKey("2026-02-29"), false);
  assert.equal(isValidDateKey("2026-02-30"), false);
  assert.equal(isValidDateKey("2026-13-01"), false);
  assert.equal(isValidDateKey("2026-00-10"), false);
  assert.equal(isValidDateKey("2026-1-1"), false);
  assert.equal(isValidDateKey(20261222), false);
  assert.equal(localDateKey("2026-02-30"), "");
  assert.equal(localDateKey("깨진값"), "");
});

function backupWith(patch) {
  const base = seedState(TODAY);
  return JSON.stringify({ ...base, ...patch });
}

test("백업 정규화: 없는 날짜 키와 임의 카드 필드를 버린다", () => {
  const base = seedState(TODAY);
  const parsed = parseImportedState(backupWith({
    completions: { "2026-02-30": ["a"], "2026-12-22": ["b"] },
    missionCompletions: { "2026-13-01": ["x"] },
    planChecks: { "2026-04-31": ["y"], "2026-12-22": ["z"] },
    cards: [{ ...base.cards[0], dataUrl: "data:image/png;base64,AAAA", evil: 1 }],
    studyLogs: [{ id: "l1", date: "2026-02-30", subject: "민법", minutes: 30 }],
    examDates: { first: "2027-02-30", second: "2027-07-03" },
  }));
  assert.deepEqual(Object.keys(parsed.completions), ["2026-12-22"]);
  assert.deepEqual(parsed.missionCompletions, {});
  assert.deepEqual(Object.keys(parsed.planChecks), ["2026-12-22"]);
  assert.equal("dataUrl" in parsed.cards[0], false);
  assert.equal("evil" in parsed.cards[0], false);
  assert.equal(parsed.studyLogs.length, 0);
  assert.equal(parsed.examDates.first, undefined);
  assert.equal(parsed.examDates.second, "2027-07-03");
  // 내보내기에서도 카드 임의 필드가 나가지 않는다.
  const exported = JSON.parse(exportState({
    ...base,
    cards: [{ ...base.cards[0], dataUrl: "data:..." }],
  }));
  assert.equal("dataUrl" in exported.cards[0], false);
});

test("백업 정규화: 조정 점수가 원점수 총점을 오염시키지 않는다", () => {
  const base = seedState(TODAY);
  const answer = {
    ...base.answers[0],
    grade: {
      total: 999, maxTotal: 999, summary: "", provider: "rule-based",
      referenceOnly: true, gradedAt: TODAY, annotations: [],
      items: [
        { rubricId: "r1", name: "쟁점", axis: "law", score: 6, maxScore: 10, reason: "", missingKeywords: [], adjustedScore: 9, adjustReason: "근거 확인" },
        { rubricId: "r2", name: "구성", axis: "ai", score: 4, maxScore: 10, reason: "", missingKeywords: [] },
      ],
    },
  };
  const parsed = parseImportedState(backupWith({ answers: [answer] }));
  const grade = parsed.answers[0].grade;
  assert.equal(grade.total, 10); // 원점수 합
  assert.equal(finalGradeTotal(grade), 13); // 조정 반영 최종
  assert.equal(grade.maxTotal, 20);
});

test("백업 정규화: 모의·계산·빈칸 기록의 불가능한 수치를 자른다", () => {
  const parsed = parseImportedState(backupWith({
    mockExams: [{
      id: "m1", at: TODAY, total: 10, correct: 99, seconds: 60,
      bySubject: [
        { subject: "민법", total: 4, correct: 9 },
        { subject: "민법", total: 2, correct: 1 },
      ],
    }],
    essayMocks: [{ id: "e1", at: TODAY, essayIds: [], seconds: 1, limitSeconds: 1, totalScore: 500, maxScore: 100 }],
    calcAttempts: [{ id: "c1", at: TODAY, kind: "x", correctSteps: 9, totalSteps: 3, firstWrongStep: -1 }],
    clozeAttempts: [{ id: "z1", at: TODAY, statuteId: "s", correct: 8, total: 2 }],
    attempts: [
      { id: "a1", questionId: "q", subject: "민법", selected: -1, correct: true, at: `${TODAY}T09:00:00` },
      { id: "a2", questionId: "q", subject: "민법", selected: 0, correct: true, at: "깨진시각" },
    ],
  }));
  assert.equal(parsed.mockExams[0].correct, 10);
  assert.deepEqual(parsed.mockExams[0].bySubject, [{ subject: "민법", total: 6, correct: 5 }]);
  assert.equal(parsed.essayMocks[0].totalScore, 100);
  assert.equal(parsed.calcAttempts[0].correctSteps, 3);
  assert.equal(parsed.clozeAttempts[0].correct, 2);
  assert.equal(parsed.attempts.length, 1);
  assert.equal(parsed.attempts[0].correct, false);
});

test("재채점 편차: 조정 점수를 반영한 최종 점수 기준이다", () => {
  const mk = (score, adjustedScore) => ({
    total: score, maxTotal: 10, summary: "", provider: "x", referenceOnly: true,
    gradedAt: TODAY, annotations: [],
    items: [{ rubricId: "r1", name: "쟁점", axis: "law", score, maxScore: 10, reason: "", missingKeywords: [], adjustedScore }],
  });
  const v = gradeVariance(mk(5, 8), mk(6, undefined));
  assert.equal(v.totalDiff, 2);
  assert.equal(v.maxItemDiff, 2);
});

test("1차 모의 초안: 왕복·낡은 초안·깨진 답안 방어", () => {
  const now = Date.parse("2026-12-22T10:00:00+09:00");
  const draft = {
    questionIds: ["q1", "q2", "q1"], answers: { q1: 2, q2: 9, qx: 1 },
    limitMinutes: 40, startedAt: now - 60_000, savedAt: "2026-12-22T10:00:00+09:00",
  };
  const parsed = parseFirstMockDraft(serializeFirstMockDraft(draft), now);
  assert.deepEqual(parsed.questionIds, ["q1", "q2"]);
  assert.deepEqual(parsed.answers, { q1: 2 });
  assert.equal(parseFirstMockDraft(serializeFirstMockDraft({ ...draft, startedAt: now - 25 * 3600_000 }), now), null);
  assert.equal(parseFirstMockDraft("not json", now), null);
  assert.equal(parseFirstMockDraft(null, now), null);
  const picked = resumableMockQuestions(parsed, [{ id: "q2" }, { id: "q3" }]);
  assert.deepEqual(picked.map((q) => q.id), ["q2"]);
});

test("출처 라벨과 법령별 그룹", () => {
  assert.equal(sourceUrlLabel("https://www.law.go.kr/%EB%B2%95%EB%A0%B9/x"), "국가법령정보센터 원문");
  assert.equal(sourceUrlLabel("https://www.q-net.or.kr/x"), "Q-Net 공식 안내");
  assert.equal(sourceUrlLabel(""), "출처 없음");
  const groups = groupStatutesByLaw([
    { lawName: "민법" }, { lawName: "헌법" }, { lawName: "민법" },
  ]);
  assert.deepEqual(groups.map((g) => [g.lawName, g.items.length]), [["민법", 2], ["헌법", 1]]);
});

test("공개 팩 확장: 조문·카드·연습·논술, 출처·확인일 기록 (배치 32에서 총량 확대)", () => {
  const statutes = publicStatutes();
  assert.ok(statutes.length >= 22);
  const rule12 = statutes.find((s) => s.id === "public-statute-rule-12");
  assert.match(rule12.body, /합리성이 없다고 판단되는 경우/);
  assert.equal(rule12.checkedAt, TODAY);
  assert.match(statutes.find((s) => s.id === "public-statute-rule-5").body, /시장가치를 기준으로 결정/);
  assert.match(statutes.find((s) => s.id === "public-statute-civil-186").body, /등기하여야 그 효력이 생긴다/);
  assert.ok(publicCards(TODAY).length >= 16);
  const questions = publicQuestions();
  assert.ok(questions.length >= 8);
  assert.ok(questions.every((q) => q.stem.includes("[연습용]") && q.explanation.includes("직접 작성한 연습 문제")));
  const essays = publicEssays();
  assert.ok(essays.length >= 2);
  assert.ok(essays.every((e) => e.title.includes("[연습]")));
  // 1차·2차 같은 비중: 연습 문제(1차)와 논술 연습(2차)이 함께 늘었다.
  assert.ok(questions.some((q) => q.subject === "민법"));
});

test("공개 팩 병합: 구버전 팩 갱신·사용자 데이터 보존·재실행 중복 없음", () => {
  const base = seedState(TODAY);
  // 배치 28 상태 흉내: 규칙 제12조 구본문(확인일 2026-12-21) + 신규 조문 없음
  const legacy = {
    ...base,
    statutes: base.statutes
      .filter((s) => !["public-statute-rule-5", "public-statute-civil-186"].includes(s.id))
      .map((s) => s.id === "public-statute-rule-12"
        ? { ...s, article: "제12조(감정평가방법의 적용 및 시산가액 조정) 제1·2항", body: "구본문", checkedAt: "2026-12-21" }
        : s),
    cards: base.cards.map((c) => c.id === publicCards(TODAY)[0].id ? { ...c, reviews: 5, dueDate: "2027-01-01" } : c),
    questions: base.questions.filter((q) => q.id !== "public-q-civil-186"),
  };
  const once = mergePublicPack(legacy, TODAY);
  const rule12 = once.state.statutes.find((s) => s.id === "public-statute-rule-12");
  assert.match(rule12.body, /합리성이 없다고 판단되는 경우/);
  assert.equal(once.state.statutes.filter((s) => s.id === "public-statute-rule-12").length, 1);
  assert.ok(once.state.statutes.some((s) => s.id === "public-statute-rule-5"));
  const card = once.state.cards.find((c) => c.id === publicCards(TODAY)[0].id);
  assert.equal(card.reviews, 5);
  assert.equal(card.dueDate, "2027-01-01");
  assert.equal(publicPackStatus(once.state).complete, true);
  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(
    twice.addedStatutes + twice.updatedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays,
    0,
  );
  assert.equal(twice.state.statutes.length, once.state.statutes.length);
  assert.equal(twice.state.cards.length, once.state.cards.length);
});

test("화면 통합: 성적·법령·백업 접이식, 첫 화면 카드 추가 없음", () => {
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.match(stats, /주간 회고 · 균형 · 영어 · 공부 시간/);
  assert.match(stats, /이어풀기/);
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /groupStatutesByLaw/);
  assert.match(law, /sourceUrlLabel/);
  const backup = readFileSync(new URL("../src/components/BackupTab.tsx", import.meta.url), "utf8");
  assert.match(backup, /연결 상태 · 기기 간 동기화 · 요약 내보내기/);
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(!page.includes("publicData"), "첫 화면에 공개 자료 카드를 쌓지 않는다");
  assert.match(page, /\[tab, loaded\]/);
});
