// mholt/PapaParse 5.7.2 (MIT) — 출처 docs/NOTICE.md
import Papa from "papaparse";
import type { AnswerRecord, Card, Question, StudyLog, Subject1, WrongNote } from "./types.ts";
import { SUBJECTS_1 } from "./types.ts";
import { finalGradeTotal } from "./score.ts";

/** 엑셀 수식 주입 방지: =, +, -, @, 탭/CR로 시작하면 작은따옴표를 붙인다. */
export function escapeCsvCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function unescapeCsvCell(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

function rowsToCsv(rows: Record<string, string>[], fields: string[]): string {
  const safe = rows.map((r) => Object.fromEntries(fields.map((f) => [f, escapeCsvCell(r[f] ?? "")])));
  // 한글 엑셀에서 깨지지 않게 BOM을 붙인다.
  return "\uFEFF" + Papa.unparse(safe, { columns: fields });
}

export function questionsToCsv(questions: Question[]): string {
  return rowsToCsv(
    questions.map((q) => ({
      subject: q.subject, stem: q.stem,
      choice1: q.choices[0] ?? "", choice2: q.choices[1] ?? "", choice3: q.choices[2] ?? "",
      choice4: q.choices[3] ?? "", choice5: q.choices[4] ?? "",
      answer: String(q.answerIndex + 1),
      // 배치 69: 복수·전원 정답이 CSV 왕복에서 단수 정답으로 바뀌던 문제.
      acceptedAnswers: (q.acceptedAnswers?.length ? q.acceptedAnswers : [q.answerIndex]).map((a) => a + 1).join("|"),
      explanation: q.explanation,
      unit: q.unit ?? "", year: q.year ? String(q.year) : "", difficulty: q.difficulty ?? "",
      // 배치 74: 원본확인 표시가 CSV 왕복에서 사라지지 않게 한다.
      needsOriginal: q.needsOriginal ? "1" : "",
    })),
    ["subject", "stem", "choice1", "choice2", "choice3", "choice4", "choice5", "answer", "acceptedAnswers", "explanation", "unit", "year", "difficulty", "needsOriginal"],
  );
}

export function cardsToCsv(cards: Card[]): string {
  return rowsToCsv(cards.map((c) => ({ front: c.front, back: c.back, kind: c.kind })), ["front", "back", "kind"]);
}

function parseRows(csv: string): Record<string, string>[] {
  const text = csv.replace(/^\uFEFF/, "");
  const result = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy" });
  return result.data.map((row) =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim(), unescapeCsvCell(String(v ?? "").trim())])),
  );
}

export interface CsvImportResult<T> { items: T[]; skipped: number }

/**
 * 배치 67: CSV 가져오기도 저장 정규화(store.ts)와 같은 길이 상한을
 * 적용하고 행 수를 제한한다. 상한 없는 가져오기는 상태·동기화
 * 페이로드를 부풀리고 다음 로드 정규화에서 조용히 잘렸다.
 */
export const CSV_MAX_ROWS = 5000;
const cap = (v: string | undefined, max: number): string => (v ?? "").slice(0, max);

export function parseQuestionsCsv(csv: string, makeId: () => string, now: string): CsvImportResult<Question> {
  const items: Question[] = [];
  let skipped = 0;
  for (const row of parseRows(csv)) {
    if (items.length >= CSV_MAX_ROWS) { skipped++; continue; }
    const subject = SUBJECTS_1.includes(row.subject as Subject1) ? (row.subject as Subject1) : null;
    const choices = [row.choice1, row.choice2, row.choice3, row.choice4, row.choice5].map((c) => cap(c, 2000));
    const answer = Number(row.answer);
    if (!subject || !row.stem || choices.some((c) => !c) || !Number.isInteger(answer) || answer < 1 || answer > 5) { skipped++; continue; }
    const accepted = [...new Set((row.acceptedAnswers ?? "").split("|").map((v) => Number(v.trim()) - 1).filter((a) => Number.isInteger(a) && a >= 0 && a <= 4))].sort((x, y) => x - y);
    items.push({
      id: makeId(), subject, stem: cap(row.stem, 10000), choices, answerIndex: answer - 1,
      acceptedAnswers: accepted.length ? accepted : undefined,
      explanation: cap(row.explanation, 10000), source: "user", createdAt: now,
      unit: cap(row.unit, 50) || undefined,
      year: Number(row.year) >= 1990 && Number(row.year) <= 2100 ? Math.floor(Number(row.year)) : undefined,
      difficulty: (["하", "중", "상"].includes(row.difficulty) ? row.difficulty : undefined) as Question["difficulty"],
      needsOriginal: ["1", "true", "Y", "예"].includes((row.needsOriginal ?? "").trim()) || undefined,
    });
  }
  return { items, skipped };
}

export function parseCardsCsv(csv: string, makeId: () => string, today: string, now: string): CsvImportResult<Card> {
  const items: Card[] = [];
  let skipped = 0;
  for (const row of parseRows(csv)) {
    if (items.length >= CSV_MAX_ROWS) { skipped++; continue; }
    if (!row.front || !row.back) { skipped++; continue; }
    items.push({
      id: makeId(), front: cap(row.front, 5000), back: cap(row.back, 10000), kind: cap(row.kind, 50) || "일반",
      intervalDays: 1, dueDate: today, reviews: 0, createdAt: now,
    });
  }
  return { items, skipped };
}

/** 오답 노트 CSV (PRD 6.13) */
export function wrongNotesToCsv(questions: Question[], notes: WrongNote[]): string {
  const byId = new Map(questions.map((q) => [q.id, q]));
  return rowsToCsv(
    notes.map((n) => {
      const q = byId.get(n.questionId);
      return {
        subject: q?.subject ?? "", unit: q?.unit ?? "", stem: q?.stem ?? "(삭제된 문제)",
        wrongCount: String(n.wrongCount), reason: n.reason ?? "",
        uncertain: n.uncertain ? "애매·찍음" : "", graduated: n.graduated ? "졸업" : "복습 중",
        lastWrongAt: n.lastWrongAt,
      };
    }),
    ["subject", "unit", "stem", "wrongCount", "reason", "uncertain", "graduated", "lastWrongAt"],
  );
}

/** 논술 답안·채점 결과 CSV */
export function answersToCsv(answers: AnswerRecord[], essayTitle: (id: string) => string): string {
  return rowsToCsv(
    answers.map((a) => ({
      essay: essayTitle(a.essayId), createdAt: a.createdAt,
      mode: a.mode ?? "", inputMode: a.inputMode ?? "",
      seconds: a.seconds ? String(a.seconds) : "",
      score: a.grade ? String(finalGradeTotal(a.grade)) : "", maxScore: a.grade ? String(a.grade.maxTotal) : "",
      provider: a.grade?.provider ?? "", summary: a.grade?.summary ?? "",
      text: a.text,
    })),
    ["essay", "createdAt", "mode", "inputMode", "seconds", "score", "maxScore", "provider", "summary", "text"],
  );
}

export function studyLogsToCsv(logs: StudyLog[]): string {
  return rowsToCsv(
    logs.map((l) => ({ date: l.date, subject: l.subject, minutes: String(l.minutes), memo: l.memo ?? "" })),
    ["date", "subject", "minutes", "memo"],
  );
}
