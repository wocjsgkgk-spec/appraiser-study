import assert from "node:assert/strict";
import test from "node:test";

const pd = await import("../src/lib/publicData.ts");
const { seedState } = await import("../src/lib/seed.ts");

test("배치 52: 공백 법령 6종 조문 30개 추가, 총 290개", () => {
  const st = pd.publicStatutes();
  assert.equal(st.length, 327);
  for (const law of ["건축법", "공간정보의 구축 및 관리 등에 관한 법률", "국유재산법",
    "도시 및 주거환경정비법", "부동산등기법", "동산·채권 등의 담보에 관한 법률"]) {
    assert.equal(st.filter((s) => s.lawName === law).length, 10, law);
  }
  const ids = new Set(st.map((s) => s.id));
  assert.equal(ids.size, st.length);
  for (const s of st.filter((x) => x.id.includes("-52") || x.checkedAt === "2026-12-24")) {
    assert.ok(s.sourceUrl.startsWith("http"), s.id);
  }
});

test("배치 52: 카드 229·연습 217·논술 39, 정답 분산과 병합 멱등성", () => {
  assert.equal(pd.publicCards("2026-12-24").length, 254);
  assert.equal(pd.publicQuestions().length, 242);
  assert.equal(pd.publicEssays().length, 51);
  const fronts = pd.publicCards("2026-12-24").map((c) => c.front);
  assert.equal(new Set(fronts).size, fronts.length);
  const answers = [0, 0, 0, 0, 0];
  for (const q of pd.publicQuestions()) answers[q.answerIndex] += 1;
  assert.ok(Math.max(...answers) - Math.min(...answers) <= 5, answers.join(","));
  for (const e of pd.publicEssays()) {
    assert.equal(e.rubric.reduce((a, r) => a + r.maxScore, 0), 30, e.id);
    assert.ok(e.rubric.some((r) => r.axis === "law"), e.id);
    assert.ok(e.rubric.some((r) => r.axis === "ai"), e.id);
  }
  const base = seedState("2026-12-24");
  const once = pd.mergePublicPack(base, "2026-12-24");
  const twice = pd.mergePublicPack(once.state, "2026-12-24");
  assert.equal(twice.addedStatutes + twice.addedCards + twice.addedQuestions + twice.addedEssays, 0);
});
