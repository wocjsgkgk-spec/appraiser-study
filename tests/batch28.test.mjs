import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ENGLISH_PRESETS, PUBLIC_DATA_CHECKED_AT, PUBLIC_SOURCES,
  mergePublicPack, publicCards, publicEssays, publicPackStatus,
  publicQuestions, publicStatutes,
} from "../src/lib/publicData.ts";
import { seedState } from "../src/lib/seed.ts";
import { EXAM_PRESET_2027, mergePresetMilestones } from "../src/lib/ops.ts";
import { parseImportedState } from "../src/lib/store.ts";

const TODAY = "2026-12-21";

test("공개 자료 팩: 조문 원문·출처·확인일 기록, 요약본 없음", () => {
  const statutes = publicStatutes();
  assert.ok(statutes.length >= 12);
  for (const s of statutes) {
    assert.equal(s.needsCheck, false, s.article);
    assert.ok(["2026-12-21", PUBLIC_DATA_CHECKED_AT, "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-30", "2026-12-31"].includes(s.checkedAt), s.article);
    assert.match(s.sourceUrl, /^https:\/\//);
    assert.ok(!s.body.includes("[요약"), s.article);
    assert.ok(s.body.length > 10, s.article); // 배치 33: 민법 제3조처럼 짧은 원문도 있어 30→20
  }
  const byArticle = new Map(statutes.map((s) => [`${s.lawName} ${s.article}`, s]));
  assert.match(byArticle.get("감정평가 및 감정평가사에 관한 법률 제1조(목적)").body, /공정한 감정평가를 도모/);
  assert.match(byArticle.get("공익사업을 위한 토지 등의 취득 및 보상에 관한 법률 제70조(취득하는 토지의 보상) 제1·2항").body, /공시지가를 기준으로/);
  assert.match(byArticle.get("감정평가에 관한 규칙 제11조(감정평가방식)").body, /공시지가기준법/);
  assert.match(byArticle.get("감정평가 및 감정평가사에 관한 법률 시행령 제10조(합격기준)").body, /최소합격인원/);
  assert.match(byArticle.get("감정평가 및 감정평가사에 관한 법률 시행령 제9조(시험과목 및 방법) 제4항").body, /5년이 되는 해의 1월 1일/);
  for (const src of PUBLIC_SOURCES) {
    assert.ok(["2026-12-21", PUBLIC_DATA_CHECKED_AT, "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-30", "2026-12-31"].includes(src.checkedAt), src.title);
    assert.match(src.url, /^https:\/\//);
  }
});

test("공개 자료 팩: 카드·연습 문제·논술은 출처 표시와 정답 범위 검증", () => {
  const cards = publicCards(TODAY);
  assert.ok(cards.length >= 10);
  assert.ok(cards.every((c) => c.back.includes("2026-12-21") || c.back.includes(PUBLIC_DATA_CHECKED_AT) || c.back.includes("2026-12-23") || c.back.includes("2026-12-24") || c.back.includes("2026-12-25") || c.back.includes("2026-12-28") || c.back.includes("2026-12-30") || c.back.includes("2026-12-31")));
  assert.ok(cards.some((c) => c.back.includes("TOEIC 700")));
  const questions = publicQuestions();
  assert.ok(questions.length >= 4);
  for (const q of questions) {
    assert.equal(q.choices.length, 5);
    assert.ok(q.answerIndex >= 0 && q.answerIndex < 5);
    assert.match(q.stem, /연습용/);
    assert.equal(q.source, "sample");
  }
  const essays = publicEssays();
  assert.ok(essays.length >= 1);
  assert.ok(essays.every((e) => e.rubric.filter((r) => r.axis === "law").every((r) => r.legalBasis?.includes("제"))));
  assert.equal(ENGLISH_PRESETS.find((p) => p.test === "TOEIC").target, 700);
  assert.equal(ENGLISH_PRESETS.find((p) => p.test === "IELTS").target, 4.5);
});

test("병합: 요약본 교체·추가, 사용자 조문과 기록 보존, 재실행 중복 없음", () => {
  const base = seedState(TODAY);
  // 구버전 상태 흉내: 조문 3개 요약본 + 사용자 조문 + 카드 복습 기록
  const legacy = {
    ...base,
    statutes: [
      { id: "sample-statute-1", lawName: "감정평가 및 감정평가사에 관한 법률", article: "제1조(목적)", body: "[요약·확인 필요] 옛 요약", promulgatedAt: "", effectiveAt: "", revisedAt: "", sourceUrl: "https://www.law.go.kr", checkedAt: "", needsCheck: true },
      { id: "user-1", lawName: "내 법령", article: "제1조", body: "사용자 조문", promulgatedAt: "", effectiveAt: "", revisedAt: "", sourceUrl: "", checkedAt: TODAY, needsCheck: false },
    ],
    cards: [{ ...base.cards[0], reviews: 7 }],
    questions: base.questions.slice(0, 5),
    essays: base.essays.slice(0, 3),
  };
  const once = mergePublicPack(legacy, TODAY);
  assert.equal(once.updatedStatutes, 1);
  assert.ok(once.addedStatutes >= 11);
  const replaced = once.state.statutes.find((s) => s.id === "sample-statute-1");
  assert.match(replaced.body, /공정한 감정평가를 도모/);
  assert.equal(replaced.needsCheck, false);
  assert.equal(once.state.statutes.find((s) => s.id === "user-1").body, "사용자 조문");
  assert.equal(once.state.cards[0].reviews, 7);
  assert.ok(once.addedCards >= 10 && once.addedQuestions >= 4 && once.addedEssays >= 1);

  const twice = mergePublicPack(once.state, TODAY);
  assert.equal(twice.addedStatutes + twice.updatedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
  assert.equal(twice.state.statutes.length, once.state.statutes.length);
  assert.equal(publicPackStatus(twice.state).complete, true);
});

test("병합: 사용자가 확인한 같은 조문은 덮어쓰지 않는다", () => {
  const base = seedState(TODAY);
  const mine = {
    ...base,
    statutes: base.statutes.map((s) =>
      s.article === "제1조(목적)" && s.lawName.includes("감정평가 및")
        ? { ...s, body: "내가 대조한 본문", needsCheck: false }
        : s),
  };
  const merged = mergePublicPack(mine, TODAY);
  assert.equal(merged.updatedStatutes, 0);
  assert.ok(merged.state.statutes.some((s) => s.body === "내가 대조한 본문"));
});

test("시드: 공개 팩 포함, 백업 왕복에서 조문·카드 유지", () => {
  const s = seedState(TODAY);
  assert.ok(s.statutes.length >= 12 && s.statutes.every((x) => !x.needsCheck));
  assert.ok(s.cards.length >= 12);
  assert.ok(s.questions.length >= 9);
  assert.ok(s.essays.length >= 4);
  const restored = parseImportedState(JSON.stringify(s));
  assert.equal(restored.statutes.length, s.statutes.length);
  assert.equal(restored.cards.length, s.cards.length);
  assert.ok(restored.statutes.every((x) => x.sourceUrl.startsWith("https://")));
});

test("2027 프리셋: 2차 접수·발표 마일스톤 중복 없이 병합", () => {
  assert.equal(EXAM_PRESET_2027.milestones.length, 3);
  assert.match(EXAM_PRESET_2027.note, /제2026-192호/);
  const existing = [{ id: "mine", label: "내 일정", date: "2027-01-01" }];
  const merged = mergePresetMilestones(existing, EXAM_PRESET_2027.milestones);
  assert.equal(merged.length, 4);
  assert.equal(mergePresetMilestones(merged, EXAM_PRESET_2027.milestones).length, 4);
  const dates = EXAM_PRESET_2027.milestones.map((m) => m.date);
  assert.deepEqual(dates, ["2027-05-06", "2027-05-17", "2027-10-27"]);
});

test("화면 연결: 법령 탭 팩 버튼·조문 검색, 첫 화면 카드 추가 없음", () => {
  const law = readFileSync(new URL("../src/components/LawTab.tsx", import.meta.url), "utf8");
  assert.match(law, /공개 자료 팩 가져오기·업데이트/);
  assert.match(law, /등록 조문 검색/);
  assert.match(law, /공식 기출 범위·원본 색인/); // 배치 49: 공공누리 기출 반영으로 안내 교체
  const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
  assert.ok(!page.includes("publicData"), "첫 화면에 공개 자료 카드를 쌓지 않는다");
  const stats = readFileSync(new URL("../src/components/StatsTab.tsx", import.meta.url), "utf8");
  assert.match(stats, /ENGLISH_PRESETS/);
  assert.match(stats, /Q-Net 사전등록/);
});
