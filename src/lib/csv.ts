// mholt/PapaParse 5.7.2 (MIT) — 출처 docs/NOTICE.md
import Papa from "papaparse";
import type { Card, Question, Subject1 } from "./types.ts";
import { SUBJECTS_1 } from "./types.ts";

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
      answer: String(q.answerIndex + 1), explanation: q.explanation,
    })),
    ["subject", "stem", "choice1", "choice2", "choice3", "choice4", "choice5", "answer", "explanation"],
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

export function parseQuestionsCsv(csv: string, makeId: () => string, now: string): CsvImportResult<Question> {
  const items: Question[] = [];
  let skipped = 0;
  for (const row of parseRows(csv)) {
    const subject = SUBJECTS_1.includes(row.subject as Subject1) ? (row.subject as Subject1) : null;
    const choices = [row.choice1, row.choice2, row.choice3, row.choice4, row.choice5].map((c) => c ?? "");
    const answer = Number(row.answer);
    if (!subject || !row.stem || choices.some((c) => !c) || !(answer >= 1 && answer <= 5)) { skipped++; continue; }
    items.push({
      id: makeId(), subject, stem: row.stem, choices, answerIndex: answer - 1,
      explanation: row.explanation ?? "", source: "user", createdAt: now,
    });
  }
  return { items, skipped };
}

export function parseCardsCsv(csv: string, makeId: () => string, today: string, now: string): CsvImportResult<Card> {
  const items: Card[] = [];
  let skipped = 0;
  for (const row of parseRows(csv)) {
    if (!row.front || !row.back) { skipped++; continue; }
    items.push({
      id: makeId(), front: row.front, back: row.back, kind: row.kind || "일반",
      intervalDays: 1, dueDate: today, reviews: 0, createdAt: now,
    });
  }
  return { items, skipped };
}
