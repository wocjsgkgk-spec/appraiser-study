import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d1 = JSON.parse(readFileSync("public/data/gichul1.json", "utf8"));
const d2 = JSON.parse(readFileSync("public/data/gichul2.json", "utf8"));
const g = await import("../src/lib/gichul.ts");
const { seedState } = await import("../src/lib/seed.ts");

test("배치 60: 해설 메모 240문항 추가, 총 2,245문항·과목 분포·잔여 275문항", () => {
  assert.equal(d1.questions.length, 2520);
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(memo.length, 2245); // 배치 59의 1,116 + 배치 60의 240
  const by = {};
  for (const q of memo) by[q.subject] = (by[q.subject] ?? 0) + 1;
  assert.deepEqual(by, {
    "민법": 510, "경제학원론": 404, "부동산학원론": 412,
    "감정평가관계법규": 514, "회계학": 405,
  });
  const rest = d1.questions.filter((q) => !q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(rest.length, 275);
  const restBy = {};
  for (const q of rest) restBy[q.subject] = (restBy[q.subject] ?? 0) + 1;
  assert.deepEqual(restBy, {
    "민법": 10, "경제학원론": 116, "부동산학원론": 28,
    "감정평가관계법규": 6, "회계학": 115,
  });
});

test("배치 60: 공식 해설 아님 표시·메모 본문·중복·확인 필요 표시", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  assert.ok(memo.every((q) => q.explanation.includes("직접 작성 해설 메모(공식 해설 아님): ")));
  assert.ok(memo.every((q) => q.explanation.includes("공식 해설은 제공되지 않습니다")));
  const bodies = memo.map((q) => q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1]);
  assert.ok(bodies.every((b) => b && b.trim().length >= 20));
  // 배치 60 신규 240개는 전부 서로 다른 본문이라 고유 본문이 배치 59보다 늘었다
  assert.ok(new Set(bodies).size >= 1058);
  // 근거 불확실·수식 전사 누락 문항은 확인 필요로 표시한다
  assert.ok(bodies.filter((b) => b.includes("확인 필요")).length >= 61);
  // 메모의 최종정답 표기가 공식 정답과 일치한다(복수·전원 정답 제외)
  for (const q of memo) {
    if (q.acceptedAnswers.length !== 1) continue;
    const body = q.explanation.split("직접 작성 해설 메모(공식 해설 아님): ")[1];
    if (body.includes("최종정답은")) {
      assert.ok(body.includes(`최종정답은 ${q.acceptedAnswers[0] + 1}번입니다`), q.id);
    }
  }
});

test("배치 60: 복수·전원 정답과 원본 확인 표시 유지", () => {
  const multi = d1.questions.filter((q) => (q.acceptedAnswers?.length ?? 0) > 1);
  assert.equal(multi.length, 19);
  assert.equal(multi.filter((q) => q.acceptedAnswers.length === 5).length, 14);
  assert.ok(d1.questions.every((q) => q.acceptedAnswers.includes(q.answerIndex)));
  for (const q of multi) {
    for (const a of q.acceptedAnswers) assert.equal(g.isCorrectAnswer(q, a), true);
  }
  assert.equal(d1.questions.filter((q) => q.needsOriginal).length, 285);
});

test("배치 60 병합: 해설 확장분 반영·멱등·사용자 수정 보존", () => {
  const base = seedState("2026-12-25");
  const once = g.mergeGichulPack(base, d1.questions, d2.essays);
  assert.equal(once.addedQuestions, 2520);
  assert.equal(
    once.state.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모")).length,
    2245,
  );
  const twice = g.mergeGichulPack(once.state, d1.questions, d2.essays);
  assert.equal(twice.addedQuestions, 0);
  assert.equal(twice.addedEssays, 0);
  assert.equal(twice.updatedItems, 0);
  assert.equal(twice.state.questions.length, once.state.questions.length);
  // 사용자가 직접 고친 해설은 재적용해도 보존된다
  const target = once.state.questions.find((q) => q.explanation.includes("직접 작성 해설 메모"));
  const edited = {
    ...once.state,
    questions: once.state.questions.map((q) =>
      q.id === target.id ? { ...q, explanation: "내 해설 메모" } : q),
  };
  const reapplied = g.mergeGichulPack(edited, d1.questions, d2.essays);
  assert.equal(
    reapplied.state.questions.find((q) => q.id === target.id).explanation,
    "내 해설 메모",
  );
  assert.ok(reapplied.preservedEdits >= 1);
});

test("배치 60: PC 전용 레이아웃 규칙과 탭 식별자, 모바일 규칙 유지", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const page = readFileSync("src/app/page.tsx", "utf8");
  assert.match(page, /<main id="main" data-tab=\{tab\}>/);
  assert.match(css, /배치 60 — PC 디자인·UI 재조치/);
  assert.match(css, /main\[data-tab="quiz"\] \.tab-section/);
  assert.match(css, /--shell-width:1600px/);
  assert.match(css, /\.law-search-sticky\{border-bottom:1px solid var\(--line\)\}/);
  // 배치 74: 법령 고정 바 결함 수정(top:69px)만 모바일 규칙 예외로 허용한다.
  const after60 = css.slice(css.indexOf("배치 60"), css.indexOf("배치 74: 법령 검색 고정 바"));
  assert.doesNotMatch(after60, /@media \(max-width:720px\)/);
  assert.match(css, /@media \(max-width:720px\)\{\s*\n\s*\.law-search-sticky\{top:69px\}/);
});
