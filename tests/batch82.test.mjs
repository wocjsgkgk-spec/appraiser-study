import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { CALC_KIND_LABEL, generateCalcProblem, gradeCalc } from "../src/lib/calc.ts";
import {
  batch82CardRows, batch82Essays, batch82Questions, batch82Statutes,
  matchesStatuteKeyword, statuteQuizKeyword,
} from "../src/lib/batch82.ts";
import { mergePublicPack, publicCards, publicEssays, publicQuestions, publicStatutes } from "../src/lib/publicData.ts";
import { seedState } from "../src/lib/seed.ts";
import { createSaveSerializer } from "../src/lib/idbStore.ts";

const d1 = JSON.parse(readFileSync(new URL("../public/data/gichul1.json", import.meta.url), "utf8"));
const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));

test("1 배치 82 기출·해설 숫자: 해설 메모 2,425·해설 없음 95·원본확인 105", () => {
  assert.equal(d1.questions.length, 2520);
  const memo = d1.questions.filter((q) => (q.explanation ?? "").includes("해설 메모"));
  assert.equal(memo.length, 2425);
  assert.equal(d1.questions.length - memo.length, 95);
  assert.equal(d1.questions.filter((q) => q.needsOriginal).length, 105);
  // 2021·2022 회계학 64문항 원본 대조분이 해설을 갖췄다.
  const acct = d1.questions.filter((q) => q.subject === "회계학" && (q.year === 2021 || q.year === 2022));
  assert.ok(acct.every((q) => (q.explanation ?? "").includes("해설 메모") || q.needsOriginal));
});

test("2 배치 82 rubric: 2018·2019 24문항 직접 작성, 잔여 48문항", () => {
  const fresh = d2.essays.filter((e) => e.year === 2018 || e.year === 2019);
  assert.equal(fresh.length, 24);
  const kw = fresh.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.keywords.length, 0), 0);
  assert.equal(kw, 386);
  const rest = d2.essays.filter((e) => e.year < 2018);
  assert.equal(rest.length, 48);
  assert.ok(rest.every((e) => e.rubric.every((r) => r.keywords.length === 0)));
  // 문제문 복사 득점률 25% 이하(배치 80 기준과 동일 방식)
  const normalize = (s) => s.replace(/\s+/g, "");
  for (const e of fresh) {
    const prompt = normalize(e.prompt);
    let hit = 0; let total = 0;
    for (const r of e.rubric) for (const k of r.keywords) {
      total += r.maxScore / Math.max(1, r.keywords.length);
      if (prompt.includes(normalize(k))) hit += r.maxScore / Math.max(1, r.keywords.length);
    }
    assert.ok(total === 0 || hit / total <= 0.25, e.id);
  }
});

test("3 배치 82 팩 규모와 중복 없음", () => {
  assert.equal(batch82Statutes.length, 36);
  assert.equal(batch82CardRows.length, 62);
  assert.equal(batch82Questions.length, 50);
  assert.equal(batch82Essays.length, 6);
  assert.equal(publicStatutes().length, 461);
  assert.equal(publicCards("2026-12-31").length, 498);
  assert.equal(publicQuestions().length, 462);
  assert.equal(publicEssays().length, 81);
  const fronts = publicCards("2026-12-31").map((c) => c.front);
  assert.equal(new Set(fronts).size, fronts.length);
  const stems = publicQuestions().map((q) => q.stem);
  assert.equal(new Set(stems).size, stems.length);
  const keys = publicStatutes().map((s) => `${s.lawName}|${s.article}`);
  assert.equal(new Set(keys).size, keys.length);
  const kinds = {};
  for (const [, , kind] of batch82CardRows) kinds[kind] = (kinds[kind] ?? 0) + 1;
  assert.equal(kinds["판례"], 12);
  const answers = [0, 0, 0, 0, 0];
  for (const q of batch82Questions) answers[q.answerIndex] += 1;
  assert.deepEqual(answers, [10, 10, 10, 10, 10]);
});

test("4 조문→관련 기출 키워드 매칭", () => {
  assert.equal(statuteQuizKeyword("민법", "제365조(저당지상의 건물에 대한 경매청구권)"), "민법 제365조");
  assert.equal(
    statuteQuizKeyword("부동산 가격공시에 관한 법률 시행규칙", "제2조(표준지 소유자의 의견제출)"),
    "부동산공시법 제2조",
  );
  const q = { stem: "민법 제365조 일괄경매", choices: ["가", "나"], explanation: "" };
  assert.ok(matchesStatuteKeyword(q, "민법 제365조"));
  assert.ok(!matchesStatuteKeyword(q, "민법 제364조"));
  assert.ok(matchesStatuteKeyword(q, ""));
});

test("5 계산 연습 12유형 생성·채점(회계·경제 추가)", () => {
  const kinds = Object.keys(CALC_KIND_LABEL);
  assert.equal(kinds.length, 12);
  for (const kind of kinds) {
    const problem = generateCalcProblem(kind, 82);
    assert.equal(problem.kind, kind);
    assert.ok(problem.steps.length >= 3, kind);
    const grade = gradeCalc(problem, problem.steps.map((s) => String(s.expected)));
    assert.equal(grade.correct, grade.total, kind);
    assert.deepEqual(generateCalcProblem(kind, 82), problem);
  }
});

test("6 저장 직렬화기: 타임아웃 뒤 늦은 옛 쓰기가 최신 본을 복원한다", async () => {
  let store = null;
  let releaseA;
  const write = (v) => {
    if (v === "A") return new Promise((res) => { releaseA = () => { store = "A"; res(true); }; });
    store = v;
    return Promise.resolve(true);
  };
  const fails = [];
  const save = createSaveSerializer(write, (v) => fails.push(v), () => {}, 20);
  save("A");
  await new Promise((r) => setTimeout(r, 40)); // A 타임아웃
  save("B");
  await new Promise((r) => setTimeout(r, 40)); // B 저장 성공
  assert.equal(store, "B");
  releaseA(); // 옛 쓰기 늦게 완료 → 최신 본 복원
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(store, "B");
});

test("7 공개 자료 팩 재적용 멱등", () => {
  const first = mergePublicPack(seedState("2026-12-31"), "2026-12-31");
  const second = mergePublicPack(first.state, "2026-12-31");
  assert.equal(second.addedCards, 0);
  assert.equal(second.addedQuestions, 0);
  assert.equal(second.addedEssays, 0);
  assert.equal(second.addedStatutes, 0);
  assert.ok(first.state.statutes.some((s) => s.id.startsWith("public-statute-b82-")));
});
