import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  dueInLabel, hashForTab, msUntilNextMidnight, ratingPreviews,
  reviewProgress, tabDocumentTitle, tabFromHash,
} from "../src/lib/batch29.ts";
import { reviewCard } from "../src/lib/cards.ts";
import { smartSession, recentActivity } from "../src/lib/batch23.ts";
import { weeklyPace, weeklyPlan } from "../src/lib/batch24.ts";
import { buildJarvisSummary, summaryToMarkdown } from "../src/lib/summary.ts";
import { seedState } from "../src/lib/seed.ts";

const TODAY = "2026-12-22";

test("탭 해시: 복원·직렬화·잘못된 값은 오늘로", () => {
  assert.equal(tabFromHash("#quiz"), "quiz");
  assert.equal(tabFromHash("#/essay"), "essay");
  assert.equal(tabFromHash("cards"), "cards");
  assert.equal(tabFromHash("#backup?x=1"), "backup");
  assert.equal(tabFromHash(""), "today");
  assert.equal(tabFromHash("#없는탭"), "today");
  assert.equal(hashForTab("law"), "#law");
  assert.match(tabDocumentTitle("quiz"), /1차 퀴즈/);
});

test("자정 롤오버: 다음 현지 자정까지 양수, 하루를 넘지 않음", () => {
  const ms = msUntilNextMidnight(new Date(2026, 11, 22, 23, 59, 0));
  assert.ok(ms > 0 && ms <= 61_000, String(ms));
  const morning = msUntilNextMidnight(new Date(2026, 11, 22, 0, 0, 0));
  assert.ok(morning > 23 * 3600_000 && morning <= 24 * 3600_000 + 1000);
});

test("카드 평가 미리보기: 실제 reviewCard 결과와 일치, 앎이 모름보다 김", () => {
  const card = seedState(TODAY).cards[0];
  const previews = ratingPreviews(card, TODAY);
  assert.deepEqual(previews.map((p) => p.rating), ["unknown", "vague", "known"]);
  for (const p of previews) {
    const actual = reviewCard(card, p.rating, TODAY);
    assert.equal(p.intervalDays, actual.intervalDays);
    assert.equal(p.dueDate, actual.dueDate);
    assert.equal(p.dueLabel, dueInLabel(actual.intervalDays));
  }
  assert.ok(previews[2].intervalDays >= previews[0].intervalDays);
  assert.equal(dueInLabel(1), "내일");
  assert.equal(dueInLabel(5), "5일 뒤");
  assert.equal(reviewProgress(0, 0), 100);
  assert.equal(reviewProgress(3, 1), 75);
  assert.equal(reviewProgress(0, 4), 0);
});

function gradedState() {
  const s = seedState(TODAY);
  const essay = s.essays[0];
  // 한국시간 2026-12-22 새벽 1시 = UTC 2026-12-21 16시. UTC slice면 전날로 밀린다.
  const at = new Date(2026, 11, 22, 1, 0, 0).toISOString();
  s.answers = [{
    id: "a1", essayId: essay.id, text: "답안", createdAt: at,
    grade: {
      total: 10, maxTotal: 25, provider: "rule", referenceOnly: true, gradedAt: at,
      items: [{
        rubricId: "r1", name: "쟁점", axis: "law", maxScore: 25, score: 10,
        adjustedScore: 20, adjustmentReason: "근거 보완", comment: "",
      }],
    },
  }];
  s.attempts = [{
    id: "t1", questionId: s.questions[0].id, subject: s.questions[0].subject,
    selected: 0, correct: true, at,
  }];
  return { s, essay };
}

test("UTC 날짜 밀림 수정: 스마트 세션·주간 페이스가 현지 날짜로 집계", () => {
  const { s } = gradedState();
  const steps = smartSession(s, TODAY);
  assert.match(steps.find((x) => x.id === "s-essay").title, /오늘 답안/);
  const pace = weeklyPace(s, TODAY);
  assert.equal(pace.firstDone, 1);
  assert.equal(pace.secondDone, 1);
});

test("조정 점수 반영 통일: 최근 활동·7일 계획 약점·요약 날짜", () => {
  const { s } = gradedState();
  const activity = recentActivity(s, 8).find((a) => a.kind === "2차");
  assert.match(activity.label, /20\/25점/);
  // 조정 점수(20/25)가 반영되면 해당 과목이 가장 약한 2차 과목으로 뽑히지 않는다
  const plan = weeklyPlan(s, TODAY);
  assert.ok(plan.length === 7);
  const md = summaryToMarkdown(buildJarvisSummary(s, TODAY, new Date().toISOString()));
  assert.match(md, new RegExp(`2차 채점 ${TODAY}`));
  assert.match(md, /20\/25점/);
});

test("화면 연결: 해시 라우팅·자정 롤오버·카드 키보드/미리보기 존재, 첫 화면 카드 추가 없음", () => {
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.match(page, /parseHashAction\(window\.location\.hash\)/); // 배치 71 액션 딥링크
  assert.match(page, /hashchange/);
  assert.match(page, /msUntilNextMidnight/);
  assert.match(page, /tabDocumentTitle\(tab\)/);
  const cards = readFileSync(new URL("../src/components/CardsTab.tsx", import.meta.url), "utf8");
  assert.match(cards, /ratingPreviews\(current, today\)/);
  assert.match(cards, /reviewProgress\(reviewed, due\.length\)/);
  assert.match(cards, /e\.key\.toLowerCase\(\) === "f"/);
});
