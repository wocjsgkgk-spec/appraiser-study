import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  chunkStatuteBody,
  citationWarning,
  excerptFor,
  rankSnippets,
  TUTOR_SNIPPET_LIMIT,
  verifyCitations,
} from "../src/lib/tutor.ts";
import { buildKnowledgeSnippets, selectTutorSnippets } from "../src/lib/batch39.ts";
import { mergeSyncDownload } from "../src/lib/batch63.ts";
import { formatImportReport, parseImportedStateWithReport } from "../src/lib/batch66.ts";
import { RAG_PROBE_QUESTIONS, runRagBenchmark } from "../src/lib/batch44.ts";
import { seedState } from "../src/lib/seed.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const d1 = JSON.parse(read("../public/data/gichul1.json"));

test("배치 66 데이터: 해설 메모 2,361·보강 필요 68·실질 2,177(배치67·68 반영)·해설 없음 159(전부 원본확인)", () => {
  const memo = d1.questions.filter((q) => q.explanation.includes("직접 작성 해설 메모"));
  const thin = memo.filter(
    (q) =>
      q.explanation.includes("관련 문항입니다. 법령 탭 조문 원문에서 요건을 확인") ||
      q.explanation.includes("요건을 확인하고 각 보기와 대조하세요"),
  );
  assert.equal(d1.questions.length, 2520);
  assert.equal(memo.length, 2361);
  assert.equal(thin.length, 0); // 배치 69 청산
  assert.equal(memo.length - thin.length, 2361);
  const none = d1.questions.filter((q) => !q.explanation.includes("직접 작성 해설 메모"));
  assert.equal(none.length, 159);
  assert.ok(none.every((q) => q.needsOriginal), "해설 없는 문항은 전부 원본확인");
  // 메모 말미 정답 표기(표준 형식)가 공식 정답과 일치한다.
  // 복수·전원 정답 등 옛 표기 변형은 제외한다.
  let standard = 0;
  for (const q of memo) {
    assert.ok(q.explanation.includes("(공식 해설 아님)"), q.id);
    if (!/최종정답은 [\d·번]+입니다\.$/.test(q.explanation)) continue;
    standard += 1;
    const ans = q.acceptedAnswers?.length ? q.acceptedAnswers : [q.answerIndex];
    const label = ans.map((a) => `${a + 1}번`).join("·");
    assert.ok(q.explanation.endsWith(`최종정답은 ${label}입니다.`), q.id);
  }
  assert.ok(standard >= 120, `표준 표기 ${standard}문항`);
});

test("배치 66 P0: 동기화 다운로드 재병합이 비팩 기록을 id 합집합으로 살린다", () => {
  const base = seedState("2026-12-30");
  const remote = {
    ...base,
    attempts: [{ id: "a-remote", questionId: "q1", subject: "민법", selected: 0, correct: true, at: "2026-12-30T00:00:00Z" }],
    answers: [{ id: "ans-remote", essayId: "e1", text: "서버 답안", createdAt: "2026-12-30T00:00:00Z" }],
    completions: { "2026-12-30": ["task-remote"] },
  };
  // 확인 창 대기 중 이 기기에서 생긴 기록
  const local = {
    ...base,
    attempts: [{ id: "a-local", questionId: "q2", subject: "민법", selected: 1, correct: false, at: "2026-12-30T01:00:00Z" }],
    answers: [{ id: "ans-local", essayId: "e1", text: "대기 중 답안", createdAt: "2026-12-30T01:00:00Z" }],
    cards: base.cards.map((c, i) => (i === 0 ? { ...c, reviews: c.reviews + 3 } : c)),
    wrongNotes: [{ questionId: "q2", wrongCount: 2, lastWrongAt: "2026-12-30T01:00:00Z", graduated: false }],
    completions: { "2026-12-30": ["task-local"] },
    quickNotes: [{ id: "note-local", text: "대기 중 메모", createdAt: "2026-12-30T01:00:00Z" }],
  };
  const merged = mergeSyncDownload(local, remote);
  assert.deepEqual(merged.attempts.map((a) => a.id).sort(), ["a-local", "a-remote"]);
  assert.deepEqual(merged.answers.map((a) => a.id).sort(), ["ans-local", "ans-remote"]);
  assert.equal(merged.cards[0].reviews, base.cards[0].reviews + 3, "카드 진행은 더 나간 쪽");
  assert.equal(merged.wrongNotes.find((n) => n.questionId === "q2")?.wrongCount, 2);
  assert.deepEqual(merged.completions["2026-12-30"].sort(), ["task-local", "task-remote"]);
  assert.ok(merged.quickNotes.some((n) => n.id === "note-local"));
});

test("배치 66 튜터: 종류별 예약 슬롯으로 1차 근거가 인용에서 사라지지 않는다", () => {
  const snippets = [];
  for (let i = 0; i < 10; i += 1) {
    snippets.push({ id: `card-${i}`, kind: "암기 카드", title: `표현대리 카드 ${i}`, body: `표현대리 상대방 선의 무과실 요건 정리 ${i}` });
  }
  snippets.push({ id: "law-1", kind: "조문", title: "민법 제126조", body: "권한을 넘은 표현대리 상대방이 정당한 이유가 있을 때 본인이 책임진다." });
  snippets.push({ id: "q-1", kind: "1차 문제", title: "표현대리에 관한 설명으로 옳지 않은 것은", body: "민법 · 감정평가사 기출 2015년\n표현대리 상대방 선의 무과실\n정답: 2번" });
  snippets.push({ id: "e-1", kind: "2차 문제", title: "표현대리 논술", body: "표현대리 상대방 보호 요건을 논하시오." });
  const ranked = selectTutorSnippets("표현대리 상대방 선의 무과실 요건은?", snippets);
  assert.ok(ranked.length <= TUTOR_SNIPPET_LIMIT);
  const kinds = new Set(ranked.map((r) => r.kind));
  assert.ok(kinds.has("1차 문제"), "1차 예약 슬롯");
  assert.ok(kinds.has("조문"), "조문 예약 슬롯");
  assert.ok(kinds.has("2차 문제"), "2차 예약 슬롯");
  // 근접 중복 카드가 상위를 독점하지 않는다.
  assert.ok(ranked.filter((r) => r.kind === "암기 카드").length <= 4);
  assert.ok(ranked.every((r) => r.excerpt.length > 0));
});

test("배치 66 튜터: 조문번호 정확 일치 부스트와 항 단위 발췌", () => {
  const body = "① 첫째 항은 일반 규정이다.\n② 둘째 항은 표현대리 상대방의 정당한 이유를 정한다.\n③ 셋째 항은 효력을 정한다.";
  assert.equal(chunkStatuteBody(body).length, 3);
  const excerpt = excerptFor({ kind: "조문", body }, ["표현대리", "정당한"]);
  assert.ok(excerpt.includes("둘째 항"), excerpt);
  const ranked = rankSnippets("민법 제126조 표현대리 요건은?", [
    { id: "other", kind: "암기 카드", title: "표현대리 요건", body: "표현대리 요건 정리" },
    { id: "law126", kind: "조문", title: "민법 제126조", body },
  ]);
  assert.equal(ranked[0].id, "law126");
});

test("배치 66 출처 오인 방지: 관련 자격·원본확인 제외, 2차 예시 표기, 조문 출처·확인일", () => {
  const base = seedState("2026-12-30");
  const state = {
    ...base,
    questions: [
      { id: "rel-1", subject: "민법", stem: "관련 자격 문제", choices: ["a", "b", "c", "d", "e"], answerIndex: 0, explanation: "해설", source: "related", createdAt: "2026-12-30T00:00:00Z", year: 2025 },
      { id: "orig-1", subject: "민법", stem: "원본확인 문제", choices: ["a", "b", "c", "d", "e"], answerIndex: 0, explanation: "", source: "official", createdAt: "2026-12-30T00:00:00Z", year: 2025, needsOriginal: true },
      { id: "off-1", subject: "민법", stem: "표현대리 지문 첫머리 문제", choices: ["보기1", "보기2", "보기3", "보기4", "보기5"], answerIndex: 1, explanation: "공식 해설은 제공되지 않습니다. 직접 작성 해설 메모(공식 해설 아님): 「민법」 관련 문항입니다. 법령 탭 조문 원문에서 요건을 확인하고 각 보기와 대조하세요. 최종정답은 2번입니다.", source: "official", createdAt: "2026-12-30T00:00:00Z", year: 2024 },
    ],
    essays: [
      { id: "essay-1", subject: "감정평가이론", title: "논술 제목", prompt: "논하시오.", rubric: [], modelAnswer: "예시 목차 본문", source: "official", createdAt: "2026-12-30T00:00:00Z", year: 2024 },
    ],
  };
  const snippets = buildKnowledgeSnippets(state);
  assert.ok(!snippets.some((s) => s.id === "rel-1"), "관련 자격 제외");
  assert.ok(!snippets.some((s) => s.id === "orig-1"), "원본확인 제외");
  const q = snippets.find((s) => s.id === "off-1");
  assert.ok(q.title.startsWith("표현대리 지문"));
  assert.ok(q.body.includes("보기1") && q.body.includes("정답: 2번") && q.body.includes("2024년"));
  assert.ok(!q.body.includes("요건을 확인하고"), "보강 필요 메모 해설은 근거에서 제외");
  assert.ok(q.meta.includes("해설 보강 필요"));
  const e = snippets.find((s) => s.id === "essay-1");
  assert.ok(e.body.includes("예시 목차·해설(공식 아님):"));
  assert.ok(!e.body.includes("모범답안:"));
  const law = snippets.find((s) => s.kind === "조문");
  assert.ok(law.tab === "law");
  assert.ok(!law.meta || typeof law.meta === "string");
});

test("배치 66 인용 사후 검증: 없는 번호·인용 누락 표시", () => {
  const ranked = [{ citation: "S1" }, { citation: "S2" }];
  const bad = verifyCitations("근거는 [S1]과 [S9]입니다.", ranked);
  assert.deepEqual(bad.unknown, ["S9"]);
  assert.deepEqual(bad.missing, ["S2"]);
  assert.ok(citationWarning(bad).includes("S9"));
  const none = verifyCitations("인용이 없는 답변", ranked);
  assert.ok(citationWarning(none).includes("출처 번호 인용이 없어"));
  const good = verifyCitations("[S1] [S2] 근거", ranked);
  assert.equal(good.ok, true);
  assert.equal(citationWarning(good), "");
});

test("배치 66 벤치마크: 과목별 probe 10개와 종류별 인용 분포", () => {
  assert.equal(RAG_PROBE_QUESTIONS.length, 10);
  const result = runRagBenchmark(buildKnowledgeSnippets(seedState("2026-12-30")));
  assert.equal(result.probes.length, 10);
  assert.ok(result.probes.every((p) => typeof p.kindCounts === "object"));
  const total = Object.values(result.citationKindCounts).reduce((a, b) => a + b, 0);
  assert.equal(total, result.probes.reduce((a, p) => a + p.rankedCount, 0));
});

test("배치 66 가져오기 정규화 보고: 버린 항목·자른 필드 수", () => {
  const base = seedState("2026-12-30");
  const raw = {
    ...base,
    questions: [
      ...base.questions.slice(0, 2),
      { id: "bad-1", subject: "민법", stem: "", choices: [], answerIndex: 0, explanation: "", source: "user", createdAt: "" },
      { id: "long-1", subject: "민법", stem: "가".repeat(10050), choices: ["a", "b", "c", "d", "e"], answerIndex: 0, explanation: "", source: "user", createdAt: "" },
    ],
  };
  const report = parseImportedStateWithReport(JSON.stringify(raw));
  assert.ok(report.droppedTotal >= 1, JSON.stringify(report.dropped));
  assert.ok(report.truncatedFields >= 1);
  assert.ok(formatImportReport(report).includes("버린 항목"));
  assert.ok(formatImportReport(report).includes("잘린 필드"));
});

test("배치 66 화면·문서 배선: 인용 발췌·탭 이동, PC 전용 규칙, 검사 기록", () => {
  const tutor = read("../src/components/TutorTab.tsx");
  assert.match(tutor, /citation-excerpt/);
  assert.match(tutor, /TAB_LABEL/);
  assert.match(tutor, /verifyCitations/);
  const route = read("../src/app/api/tutor/route.ts");
  assert.match(route, /TUTOR_SNIPPET_LIMIT/);
  assert.match(route, /verifyCitations/);
  const css = read("../src/app/globals.css");
  assert.match(css, /@media \(min-width:1180px\)\{\s*\n\s*button\.ghost,\.focus-list \.ghost,\.card li>button\.ghost,\.citation-list \.ghost,a\.source-link\{min-height:40px\}/);
  const notice = read("../docs/NOTICE.md");
  assert.match(notice, /infiniflow\/ragflow/);
  assert.match(notice, /pbakaus\/impeccable/);
  assert.match(notice, /단정하지 않으며/);
  const backup = read("../src/components/BackupTab.tsx");
  assert.match(backup, /합집합으로 병합/);
  assert.match(backup, /정규화 보고/);
});
