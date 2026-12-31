import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const d2 = JSON.parse(readFileSync(new URL("../public/data/gichul2.json", import.meta.url), "utf8"));
const RUBRIC_IDS = ["law-basis", "calc", "issue", "logic", "structure"];
const SUBJECTS = ["감정평가 및 보상법규", "감정평가실무", "감정평가이론"];
const done = d2.essays.filter((e) => e.year >= 2024 && e.year <= 2026);
const rest = d2.essays.filter((e) => e.year < 2018); // 배치82: 2018·2019 작성 완료

test("배치79 2차 rubric 키워드: 2024~2026 36문항 전 항목 작성", () => {
  assert.equal(d2.checkedAt, "2026-12-31"); // 배치80 갱신
  assert.equal(d2.essays.length, 156);
  assert.equal(new Set(d2.essays.map((e) => e.id)).size, 156);
  assert.equal(done.length, 36);
  for (const year of [2024, 2025, 2026]) {
    assert.equal(done.filter((e) => e.year === year).length, 12);
  }
  // 배치79 신규 작성분(2024·2025년 24문항·120항목)과 2026년 기존분
  const fresh = done.filter((e) => e.year <= 2025);
  assert.equal(fresh.length, 24);
  assert.equal(fresh.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.keywords.length, 0), 0), 387);
  assert.equal(done.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.keywords.length, 0), 0), 579);

  const generic = new Set(["설명", "검토", "자료", "내용", "사항", "문제"]);
  for (const e of done) {
    assert.deepEqual(e.rubric.map((r) => r.id), RUBRIC_IDS, e.id);
    for (const r of e.rubric) {
      assert.ok(r.keywords.length >= 2 && r.keywords.length <= 7, `${e.id}/${r.id}: ${r.keywords.length}`);
      const norm = r.keywords.map((k) => k.trim());
      assert.deepEqual(norm, r.keywords, `${e.id}/${r.id} 공백`);
      assert.ok(norm.every((k) => k.length >= 2), `${e.id}/${r.id} 짧은 키워드`);
      assert.equal(new Set(norm).size, norm.length, `${e.id}/${r.id} 중복 키워드`);
      assert.ok(norm.every((k) => !generic.has(k)), `${e.id}/${r.id} 일반어 키워드`);
    }
    // structure는 2026년 기존분과 같은 고정 목차 키워드
    assert.deepEqual(e.rubric.find((r) => r.id === "structure").keywords, ["서론", "본론", "결론"], e.id);
    // 법령 축 항목의 legalBasis 유지, 공식 채점기준 아님 표시 유지
    for (const id of ["law-basis", "calc"]) {
      const basis = e.rubric.find((r) => r.id === id).legalBasis;
      assert.ok(typeof basis === "string" && basis.length > 0, `${e.id}/${id} legalBasis`);
    }
    assert.ok(e.modelAnswer.includes("공식 모범답안·채점기준 아님"), e.id);
  }
});

test("배치79 잔여 2014~2017년 48문항은 빈 배열 유지(배치80·81·82 반영)", () => {
  assert.equal(rest.length, 48);
  for (const e of rest) {
    assert.deepEqual(e.rubric.map((r) => r.id), RUBRIC_IDS, e.id);
    assert.ok(e.rubric.every((r) => Array.isArray(r.keywords) && r.keywords.length === 0), e.id);
  }
});

test("배치79 총점·배점 불변과 연도×과목 실전세트 9개 완성", () => {
  const points = { 1: 40, 2: 30, 3: 20, 4: 10 };
  for (const e of done) {
    assert.ok(e.rubric.every((r) => r.maxScore > 0), e.id);
    assert.equal(e.rubric.reduce((a, r) => a + r.maxScore, 0), points[e.examNumber], e.id);
  }
  let sets = 0;
  for (const year of [2024, 2025, 2026]) {
    assert.equal(
      done.filter((e) => e.year === year).reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.maxScore, 0), 0),
      300,
    );
    for (const subject of SUBJECTS) {
      const set = done.filter((e) => e.year === year && e.subject === subject);
      assert.deepEqual(set.map((e) => e.examNumber).sort(), [1, 2, 3, 4], `${year} ${subject}`);
      assert.equal(set.reduce((a, e) => a + e.rubric.reduce((x, r) => x + r.maxScore, 0), 0), 100);
      assert.ok(set.every((e) => e.rubric.every((r) => r.keywords.length > 0)), `${year} ${subject}`);
      sets += 1;
    }
  }
  assert.equal(sets, 9);
});
