/**
 * 백업 ZIP 묶음과 시험 일정 캘린더(.ics) 내보내기.
 *
 * 벤더링(버전 고정 npm 의존성):
 * - fflate 0.8.4 (MIT, https://github.com/101arrowz/fflate) — ZIP 압축
 * - ical-generator 11.1.5 (MIT, https://github.com/sebbo2002/ical-generator) — .ics 생성
 * 둘 다 런타임 의존성 0, 2026-12-18 검사(라이선스·유지보수·크기) 후 채택.
 */
import { strToU8, zipSync } from "fflate";
import ical, { ICalAlarmType } from "ical-generator";

export interface BundleFile {
  name: string;
  text: string;
}

/** 파일 이름이 ZIP 안에서 안전하게 쓰이도록 경로 구분자 등을 제거한다. */
export function safeBundleName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, "_").replace(/^\.+/, "").trim();
  return cleaned || "file.txt";
}

/** 텍스트 파일들을 하나의 ZIP 바이트로 묶는다. 이름 중복은 뒤에 번호를 붙인다. */
export function buildZipBundle(files: BundleFile[]): Uint8Array {
  const used = new Set<string>();
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    let name = safeBundleName(file.name);
    if (used.has(name)) {
      const dot = name.lastIndexOf(".");
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      let i = 2;
      while (used.has(`${stem}-${i}${ext}`)) i += 1;
      name = `${stem}-${i}${ext}`;
    }
    used.add(name);
    entries[name] = strToU8(file.text);
  }
  return zipSync(entries, { level: 6 });
}

export interface ExamCalendarInput {
  first?: string; // YYYY-MM-DD
  second?: string;
  applyStart?: string;
  applyEnd?: string;
  milestones?: { label: string; date: string; done?: boolean }[];
  /** 알림 시점(일 전). 기본 30·7·1일 전 */
  remindDaysBefore?: number[];
}

function parseDateKey(key: string | undefined): Date | null {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  // 2027-02-30 같은 존재하지 않는 날짜는 버린다.
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date;
}

/**
 * 1차·2차 시험일을 종일 일정 + 사전 알림으로 담은 .ics 문자열.
 * 유효한 시험일이 하나도 없으면 null.
 */
export function buildExamCalendar(input: ExamCalendarInput): string | null {
  const events: { label: string; date: Date; endDate?: Date }[] = [];
  const applyStart = parseDateKey(input.applyStart);
  const applyEnd = parseDateKey(input.applyEnd);
  if (applyStart) {
    events.push({
      label: "감정평가사 원서 접수",
      date: applyStart,
      // 종료일이 시작일보다 빠르면 하루짜리 일정으로 둔다.
      endDate: applyEnd && applyEnd >= applyStart ? applyEnd : undefined,
    });
  }
  const first = parseDateKey(input.first);
  const second = parseDateKey(input.second);
  if (first) events.push({ label: "감정평가사 1차 시험", date: first });
  if (second) events.push({ label: "감정평가사 2차 시험", date: second });
  for (const m of input.milestones ?? []) {
    const date = parseDateKey(m.date);
    if (date && m.label.trim() && !m.done) {
      events.push({ label: m.label.trim().slice(0, 80), date });
    }
  }
  if (events.length === 0) return null;

  const remind = (input.remindDaysBefore ?? [30, 7, 1]).filter(
    (d) => Number.isFinite(d) && d > 0,
  );
  const cal = ical({ name: "감정평가사 시험 일정", prodId: "//appraiser-study//exam//KO" });
  for (const { label, date, endDate } of events) {
    const end = new Date((endDate ?? date).getTime() + 24 * 60 * 60 * 1000);
    const event = cal.createEvent({
      start: date,
      end,
      allDay: true,
      summary: label,
      description: "감정평가사 학습 프로그램에서 내보낸 일정입니다. 최종 일정은 큐넷 공고로 확인하세요.",
    });
    for (const days of remind) {
      event.createAlarm({
        type: ICalAlarmType.display,
        triggerBefore: days * 24 * 60 * 60,
        description: `${label} ${days}일 전입니다.`,
      });
    }
  }
  return cal.toString();
}
