import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const batch35 = css.slice(css.indexOf("배치 35"));

test("배치 35 모바일 독: 9개 탭을 스크롤 없이 모두 표시한다", () => {
  assert.ok(batch35.includes("overflow:hidden"), "독 가로 스크롤 제거");
  assert.ok(batch35.includes("flex:1 1 0"), "탭 균등 분할");
  assert.ok(batch35.includes("min-width:0"), "탭 눌림 방지");
  assert.ok(!batch35.includes("flex:0 0 62px"), "고정 너비 탭 없음");
});

test("배치 35 모바일 헤더·타이머: 버튼 눌림과 겹침 축소", () => {
  assert.ok(batch35.includes(".header-actions{gap:5px"), "헤더 버튼 간격");
  assert.ok(batch35.includes('content:"⌕"'), "검색 버튼 아이콘 표시");
  assert.ok(batch35.includes("bottom:calc(82px"), "타이머는 독 위에 배치");
  assert.ok(batch35.includes("overflow-x:clip"), "가로 넘침 차단");
});

test("배치 35 모바일 행·표: 선택칸 균일 너비와 첫 열 라벨 보호", () => {
  assert.ok(batch35.includes(".row>label select{width:100%!important"), "선택칸 균일 너비");
  assert.ok(batch35.includes("th:first-child,td:first-child{min-width:96px}"), "표 첫 열 보호");
  assert.ok(batch35.includes('input[aria-label="등록 조문 검색"]'), "법령 검색 전폭");
  assert.ok(page.includes("1·2차 균형"), "히어로 지표 라벨 축약");
  assert.ok(!page.includes("1차·2차 균형 (최근 7일)"), "긴 라벨 제거");
});
