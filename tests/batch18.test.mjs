import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
// 배치 18 규칙만 검사한다 (이전 배치 규칙과 섞이지 않게 뒤쪽만 본다).
const batch18 = css.slice(css.indexOf("배치 18"));

test("배치 회귀: 셸 너비로 헤더·본문·푸터가 정렬된다", () => {
  assert.match(batch18, /--shell-width:1480px/);
  assert.match(batch18, /\.app-header-inner\{max-width:var\(--shell-width\)/);
  assert.match(batch18, /main\{[^}]*max-width:var\(--shell-width\)/);
  // 사이드바는 화면 왼쪽 끝이 아니라 셸 왼쪽 끝에 붙는다.
  assert.match(batch18, /left:max\(var\(--shell-gutter\),calc\(50vw - \(var\(--shell-width\) \/ 2\)/);
  // 짧은 탭에서도 본문이 뷰포트 높이를 채운다.
  assert.match(batch18, /min-height:calc\(100dvh - var\(--header-height\) - 54px\)/);
});

test("배치 회귀: 중간 너비는 사이드바 대신 상단 탭으로 전폭을 쓴다", () => {
  assert.match(batch18, /@media \(min-width:1180px\)/);
  assert.match(batch18, /@media \(min-width:721px\) and \(max-width:1179px\)/);
  assert.match(batch18, /nav\.tabs\{\s*position:sticky/);
});

test("배치 회귀: 넓은 화면에서 큐·패널이 2열 그리드다", () => {
  assert.match(page, /className="queue-list"/);
  assert.match(page, /className="today-panels"/);
  assert.match(batch18, /@media \(min-width:1400px\)\{[^}]*\.queue-list\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/s);
  assert.match(batch18, /\.today-panels\{grid-template-columns:minmax\(0,1\.35fr\) minmax\(0,1fr\)\}/);
  // 히어로가 첫 화면의 중심 요소로 먼저 렌더링된다.
  assert.ok(page.indexOf("study-hero") < page.indexOf("cockpit-strip"));
  assert.ok(page.indexOf("cockpit-strip") < page.indexOf("queue-list"));
});

test("배치 회귀: 모바일 히어로 2열·하단 여백 한 번만", () => {
  assert.match(batch18, /\.study-hero\{\s*display:grid;grid-template-columns:minmax\(0,1fr\) auto;/);
  assert.match(batch18, /\.study-ring\{grid-column:2;grid-row:2;/);
  assert.match(batch18, /\.study-goal-label,\.study-goal-input,\.hero-next,\.hero-done\{grid-column:1\/-1\}/);
  // 본문 하단 여백은 짧게, 플로팅 독 clearance는 푸터에서 한 번만 확보한다.
  assert.match(batch18, /main\{padding:14px 14px 28px;/);
  assert.match(batch18, /\.app-footer\{padding:16px 14px calc\(104px \+ env\(safe-area-inset-bottom,0px\)\)\}/);
});
