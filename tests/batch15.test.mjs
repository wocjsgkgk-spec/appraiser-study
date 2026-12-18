import test from "node:test";
import assert from "node:assert/strict";
import { dataQuality, weeklyReview } from "../src/lib/review.ts";

const base = { version:1, questions:[], attempts:[], wrongNotes:[], essays:[], answers:[], cards:[], statutes:[], usage:[], completions:{} };

test("데이터 점검: 샘플만 있으면 기출·문항·백업 경고를 낸다", () => {
  const s = { ...base,
    questions:[{id:"q1",subject:"민법",stem:"s",choices:["a"],answerIndex:0,explanation:"",source:"sample",createdAt:"2026-12-01"}],
    essays:[{id:"e1",subject:"감정평가이론",title:"t",prompt:"p",rubric:[],source:"sample",createdAt:"2026-12-01"}],
    statutes:[{id:"s1",lawName:"법",article:"1조",body:"b",promulgatedAt:"",effectiveAt:"",revisedAt:"",sourceUrl:"",checkedAt:"2026-01-01",needsCheck:true}],
  };
  const titles = dataQuality(s, "2026-12-18").map(i=>i.title).join(" ");
  assert.match(titles, /실제 기출/); assert.match(titles, /실제 2차 문항/);
  assert.match(titles, /원문 확인/); assert.match(titles, /백업 기록/);
});

test("주간 회고: 약한 과목과 다음 주 집중을 만든다", () => {
  const attempts = Array.from({length:6},(_,i)=>({id:`a${i}`,questionId:"q",subject:"회계학",selected:0,correct:i===0,at:"2026-12-18T10:00:00"}));
  const r = weeklyReview({ ...base, attempts }, "2026-12-18");
  assert.match(r.markdown, /회계학/); assert.ok(r.focus.length >= 2);
  assert.match(r.markdown, /합격 예측이 아닙니다/);
});

test("데이터 점검: 갖춰진 상태에서는 경고가 없다", () => {
  const s = { ...base,
    questions:[{id:"q1",subject:"민법",stem:"s",choices:["a"],answerIndex:0,explanation:"해설",source:"user",createdAt:"2026-12-01"}],
    essays:[{id:"e1",subject:"감정평가이론",title:"t",prompt:"p",rubric:[],modelAnswer:"모범",source:"user",createdAt:"2026-12-01"}],
    examDates:{first:"2027-04-03",applyStart:"2027-02-01",applyEnd:"2027-02-05"}, lastBackupAt:"2026-12-18T09:00:00",
  };
  assert.equal(dataQuality(s, "2026-12-18").length, 0);
});
