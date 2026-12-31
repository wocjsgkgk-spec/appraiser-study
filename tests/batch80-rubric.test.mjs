import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));
const RUBRIC_IDS = ["law-basis", "calc", "issue", "logic", "structure"];
const SUBJECTS = ["감정평가 및 보상법규", "감정평가실무", "감정평가이론"];
const done = d2.essays.filter((e) => e.year >= 2022 && e.year <= 2026);
const fresh = d2.essays.filter((e) => e.year === 2022 || e.year === 2023);
const rest = d2.essays.filter((e) => e.year < 2018); // 배치 82: 2018·2019 작성 완료
const keywordCount = (essays) =>
  essays.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.keywords.length, 0), 0);
const normalize = (s) => s.replace(/\s+/g, "");

test("배치80 2차 rubric 키워드: 2022~2026년 60문항 직접 작성 완료, 잔여 72문항(배치81)", () => {
  assert.equal(d2.checkedAt, "2026-12-31");
  assert.equal(d2.essays.length, 156);
  assert.equal(new Set(d2.essays.map((e) => e.id)).size, 156);
  assert.equal(done.length, 60);
  assert.equal(rest.length, 48);
  for (const year of [2022, 2023, 2024, 2025, 2026]) {
    assert.equal(done.filter((e) => e.year === year).length, 12, `${year}년`);
  }
  // 배치80 신규 작성분(2022·2023년)과 기존 2024~2026년 작성분 총량 고정
  assert.equal(fresh.length, 24);
  assert.equal(keywordCount(fresh), 386);
  assert.equal(keywordCount(done.filter((e) => e.year >= 2024)), 579);
  assert.equal(keywordCount(done), 965);
  // 문항당 평균 밀도는 기존 작성분(579/36≈16.1)과 같은 수준
  assert.ok(Math.abs(keywordCount(fresh) / fresh.length - 579 / 36) < 0.1);

  // 연도×과목별 신규 키워드 수 (문제 1~4 순서)
  const expected = {
    "2023-감정평가 및 보상법규": [18, 17, 16, 14],
    "2023-감정평가실무": [18, 17, 15, 14],
    "2023-감정평가이론": [18, 17, 15, 14],
    "2022-감정평가 및 보상법규": [18, 17, 16, 14],
    "2022-감정평가실무": [18, 17, 15, 14],
    "2022-감정평가이론": [18, 17, 15, 14],
  };
  for (const year of [2023, 2022]) {
    for (const subject of SUBJECTS) {
      const set = fresh
        .filter((e) => e.year === year && e.subject === subject)
        .sort((a, b) => a.examNumber - b.examNumber);
      assert.deepEqual(set.map((e) => e.examNumber), [1, 2, 3, 4], `${year} ${subject}`);
      assert.deepEqual(
        set.map((e) => e.rubric.reduce((x, r) => x + r.keywords.length, 0)),
        expected[`${year}-${subject}`],
        `${year} ${subject} 키워드 수`,
      );
    }
  }

  const generic = new Set(["설명", "검토", "자료", "내용", "사항", "문제"]);
  for (const e of fresh) {
    assert.deepEqual(e.rubric.map((r) => r.id), RUBRIC_IDS, e.id);
    for (const r of e.rubric) {
      assert.ok(r.keywords.length >= 2 && r.keywords.length <= 6, `${e.id}/${r.id}: ${r.keywords.length}`);
      assert.deepEqual(r.keywords.map((k) => k.trim()), r.keywords, `${e.id}/${r.id} 공백`);
      assert.ok(r.keywords.every((k) => k.length >= 2), `${e.id}/${r.id} 짧은 키워드`);
      assert.equal(new Set(r.keywords).size, r.keywords.length, `${e.id}/${r.id} 중복 키워드`);
      assert.ok(r.keywords.every((k) => !generic.has(k)), `${e.id}/${r.id} 일반어 키워드`);
    }
    assert.deepEqual(e.rubric.find((r) => r.id === "structure").keywords, ["서론", "본론", "결론"], e.id);
    for (const id of ["law-basis", "calc"]) {
      const basis = e.rubric.find((r) => r.id === id).legalBasis;
      assert.ok(typeof basis === "string" && basis.length > 0, `${e.id}/${id} legalBasis`);
    }
    // 공식 모범답안·채점기준 아님 표시 유지
    assert.ok(e.modelAnswer.includes("공식 모범답안·채점기준 아님"), e.id);
  }
  // 법규 과목 법령 축은 조문·요건 용어를 포함한다
  for (const e of fresh.filter((x) => x.subject === "감정평가 및 보상법규")) {
    const law = e.rubric.find((r) => r.id === "law-basis").keywords;
    assert.ok(law.some((k) => /제\d+조/.test(k)), `${e.id} 조문 키워드`);
  }
});

test("배치80·81·82 잔여 2014~2017년 48문항은 빈 배열 유지", () => {
  for (const e of rest) {
    assert.deepEqual(e.rubric.map((r) => r.id), RUBRIC_IDS, e.id);
    assert.ok(e.rubric.every((r) => Array.isArray(r.keywords) && r.keywords.length === 0), e.id);
  }
});

test("배치80 총점·배점 불변과 연도×과목 실전세트 15개 완성", () => {
  const points = { 1: 40, 2: 30, 3: 20, 4: 10 };
  let sets = 0;
  for (const year of [2022, 2023, 2024, 2025, 2026]) {
    const yearSet = done.filter((e) => e.year === year);
    assert.equal(yearSet.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.maxScore, 0), 0), 300);
    for (const subject of SUBJECTS) {
      const set = yearSet.filter((e) => e.subject === subject);
      assert.deepEqual(set.map((e) => e.examNumber).sort(), [1, 2, 3, 4], `${year} ${subject}`);
      assert.equal(set.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.maxScore, 0), 0), 100);
      assert.ok(set.every((e) => e.rubric.every((r) => r.keywords.length > 0)), `${year} ${subject}`);
      sets += 1;
    }
  }
  assert.equal(sets, 15);
  for (const e of fresh) {
    assert.ok(e.rubric.every((r) => r.maxScore > 0), e.id);
    assert.equal(e.rubric.reduce((a, r) => a + r.maxScore, 0), points[e.examNumber], e.id);
  }
});

test("배치80 키워드 품질: 문제문 베끼기로는 높은 점수를 받지 못한다", () => {
  // 공백을 제거한 문제문에 키워드가 그대로 들어 있는지를 보는 엄격한 검사.
  // 답안 쪽 용어(조문·요건, 산식·자료, 쟁점·논리 전개어)를 골라
  // 문제문 복붙 답안의 가중 득점률이 문항마다 25%를 넘지 않게 한다.
  let verbatim = 0;
  let nonStructure = 0;
  for (const e of fresh) {
    const prompt = normalize(e.prompt);
    const kws = e.rubric.slice(0, 4).flatMap((r) => r.keywords);
    nonStructure += kws.length;
    verbatim += kws.filter((k) => prompt.includes(normalize(k))).length;
    const maxTotal = e.rubric.reduce((a, r) => a + r.maxScore, 0);
    const copyScore = e.rubric.reduce(
      (a, r) => a + (r.maxScore * r.keywords.filter((k) => prompt.includes(normalize(k))).length) / r.keywords.length,
      0,
    );
    assert.ok(copyScore / maxTotal <= 0.25, `${e.id} 문제문 복붙 득점률 ${copyScore / maxTotal}`);
  }
  assert.ok(verbatim / nonStructure <= 0.2, `문제문 그대로인 키워드 비율 ${verbatim}/${nonStructure}`);
});
