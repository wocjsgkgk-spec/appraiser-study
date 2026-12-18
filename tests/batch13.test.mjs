import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { buildExamCalendar, buildZipBundle, safeBundleName } from "../src/lib/bundle.ts";
import { SHORTCUT_HINT, TAB_ORDER, shortcutBindings } from "../src/lib/shortcuts.ts";

test("ZIP 묶음: 한글 파일 내용 왕복과 이름 중복·경로 문자 처리", () => {
  const zip = buildZipBundle([
    { name: "backup-2026-12-18.json", text: '{"메모":"감정평가"}' },
    { name: "cards.csv", text: "앞면,뒷면\n공시지가,표준지" },
    { name: "cards.csv", text: "중복 이름" },
    { name: "../위험/이름.txt", text: "경로 문자 제거" },
  ]);
  const out = unzipSync(zip);
  assert.equal(strFromU8(out["backup-2026-12-18.json"]), '{"메모":"감정평가"}');
  assert.match(strFromU8(out["cards.csv"]), /공시지가/);
  assert.equal(strFromU8(out["cards-2.csv"]), "중복 이름");
  assert.ok(Object.keys(out).every((name) => !name.includes("/") && !name.includes("..")));
  assert.equal(safeBundleName("a/b:c.txt"), "a_b_c.txt");
  assert.equal(safeBundleName("..."), "file.txt");
});

test("시험 캘린더: 종일 일정과 30·7·1일 전 알림, 잘못된 날짜 제외", () => {
  const ics = buildExamCalendar({ first: "2027-04-03", second: "2027-07-03" });
  assert.ok(ics);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /감정평가사 1차 시험/);
  assert.match(ics, /감정평가사 2차 시험/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270403/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270703/);
  assert.equal((ics.match(/BEGIN:VALARM/g) ?? []).length, 6);
  assert.match(ics, /TRIGGER:-P30D/);
  assert.match(ics, /TRIGGER:-P7D/);
  assert.match(ics, /TRIGGER:-P1D/);
  assert.equal(buildExamCalendar({}), null);
  assert.equal(buildExamCalendar({ first: "2027-02-30" }), null);
  const onlyFirst = buildExamCalendar({ first: "2027-04-03", remindDaysBefore: [7] });
  assert.equal((onlyFirst.match(/BEGIN:VEVENT/g) ?? []).length, 1);
  assert.equal((onlyFirst.match(/BEGIN:VALARM/g) ?? []).length, 1);
});

test("단축키: Alt+1~9가 탭 순서대로 이동하고 기본 동작을 막는다", () => {
  const visited = [];
  const bindings = shortcutBindings((tab) => visited.push(tab));
  assert.deepEqual(Object.keys(bindings), TAB_ORDER.map((_, i) => `Alt+${i + 1}`));
  let prevented = 0;
  for (const key of Object.keys(bindings)) {
    bindings[key]({ preventDefault: () => { prevented += 1; } });
  }
  assert.deepEqual(visited, [...TAB_ORDER]);
  assert.equal(prevented, TAB_ORDER.length);
  assert.match(SHORTCUT_HINT, /Alt\+1~9/);
});
