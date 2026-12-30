/**
 * 자비스 요약 내보내기: 오늘 큐·진행률·과락위험·복습카드·최근 점수를
 * 마크다운/JSON으로 만든다. 읽기 전용 요약이며 원본 데이터가 아니므로
 * 이 파일로 복원·가져오기는 할 수 없다 (복원은 JSON 백업 사용).
 */
import { dueCards } from "./cards.ts";
import { buildTodayQueue, daysUntil } from "./queue.ts";
import { activeWrongQuestions, subjectStats } from "./quiz.ts";
import { readiness } from "./readiness.ts";
import { nextMilestone, studyPhase } from "./schedule.ts";
import type { AppState } from "./types.ts";
import { finalGradeTotal } from "./score.ts";
import { localDateKey } from "./exam.ts";

export interface JarvisSummary {
  schema: "appraiser-study-summary/v1";
  readOnly: true;
  generatedAt: string;
  date: string;
  examDday: { first: number | null; second: number | null };
  nextMilestone: { label: string; date: string; daysLeft: number; status: string } | null;
  studyPhase: string | null;
  todayQueue: {
    total: number;
    done: number;
    percent: number;
    tasks: { title: string; detail: string; done: boolean; minutes: number }[];
  };
  failRiskSubjects: { subject: string; accuracy: number | null }[];
  subjectAccuracy: { subject: string; total: number; accuracy: number | null }[];
  dueCards: { count: number; totalCards: number; nextFronts: string[] };
  activeWrongCount: number;
  readiness: { score: number | null; firstScore: number | null; secondScore: number | null };
  recentFirstMocks: { at: string; correct: number; total: number }[];
  recentEssayGrades: {
    at: string;
    title: string;
    total: number;
    maxTotal: number;
    provider: string;
    referenceOnly: boolean;
  }[];
  studyMinutesToday: number;
  lastBackupAt: string | null;
}

export function buildJarvisSummary(
  state: AppState,
  today: string,
  generatedAt: string,
): JarvisSummary {
  const due = dueCards(state.cards, today);
  const wrong = activeWrongQuestions(state.questions, state.wrongNotes);
  const queue = buildTodayQueue(state, today, {
    wrongCount: wrong.length,
    dueCardCount: due.length,
  });
  const done = queue.filter((t) => t.done).length;
  const stats = subjectStats(state.attempts, state.questions);
  const ready = readiness(state);
  const graded = state.answers
    .filter((a) => a.grade && a.grade.maxTotal > 0)
    .slice(-3)
    .reverse();
  return {
    schema: "appraiser-study-summary/v1",
    readOnly: true,
    generatedAt,
    date: today,
    examDday: {
      first: daysUntil(state.examDates?.first, today),
      second: daysUntil(state.examDates?.second, today),
    },
    nextMilestone: (() => {
      const m = nextMilestone(state.examDates, today);
      return m ? { label: m.label, date: m.date, daysLeft: m.daysLeft, status: m.status } : null;
    })(),
    studyPhase: studyPhase(state.examDates, today)?.label ?? null,
    todayQueue: {
      total: queue.length,
      done,
      percent: queue.length ? Math.round((done / queue.length) * 100) : 0,
      tasks: queue.map((t) => ({
        title: t.title,
        detail: t.detail,
        done: t.done,
        minutes: t.minutes,
      })),
    },
    failRiskSubjects: stats
      .filter((s) => s.failRisk)
      .map((s) => ({ subject: s.subject, accuracy: s.accuracy })),
    subjectAccuracy: stats.map((s) => ({
      subject: s.subject,
      total: s.total,
      accuracy: s.accuracy,
    })),
    dueCards: {
      count: due.length,
      totalCards: state.cards.length,
      nextFronts: due.slice(0, 5).map((c) => c.front.slice(0, 80)),
    },
    activeWrongCount: wrong.length,
    readiness: {
      score: ready.score,
      firstScore: ready.firstScore,
      secondScore: ready.secondScore,
    },
    recentFirstMocks: (state.mockExams ?? [])
      .slice(-3)
      .reverse()
      .map((m) => ({ at: m.at, correct: m.correct, total: m.total })),
    recentEssayGrades: graded.map((a) => ({
      at: a.grade?.gradedAt || a.createdAt,
      title: state.essays.find((e) => e.id === a.essayId)?.title ?? "(삭제된 문항)",
      total: a.grade ? finalGradeTotal(a.grade) : 0,
      maxTotal: a.grade?.maxTotal ?? 0,
      provider: a.grade?.provider ?? "",
      referenceOnly: a.grade?.referenceOnly ?? true,
    })),
    studyMinutesToday: (state.studyLogs ?? [])
      .filter((l) => l.date === today)
      .reduce((sum, l) => sum + l.minutes, 0),
    lastBackupAt: state.lastBackupAt ?? null,
  };
}

function ddayText(days: number | null): string {
  if (days === null) return "시험일 미설정";
  return days === 0 ? "D-Day" : days > 0 ? `D-${days}` : `D+${-days}`;
}

export function summaryToMarkdown(s: JarvisSummary): string {
  const lines: string[] = [
    `# 감정평가사 학습 요약 (${s.date})`,
    "",
    "> 읽기 전용 요약입니다. 원본 데이터가 아니며 이 파일로 복원할 수 없습니다. 복원은 JSON 백업을 쓰세요.",
    "",
    `- 생성 시각: ${s.generatedAt}`,
    `- 시험일: 1차 ${ddayText(s.examDday.first)} · 2차 ${ddayText(s.examDday.second)}`,
    `- 다음 일정: ${s.nextMilestone ? `${s.nextMilestone.label} ${s.nextMilestone.date} (${s.nextMilestone.status === "ongoing" ? "진행 중" : ddayText(s.nextMilestone.daysLeft)})` : "설정된 일정 없음"}${s.studyPhase ? ` · ${s.studyPhase}` : ""}`,
    `- 오늘 진행률: ${s.todayQueue.done}/${s.todayQueue.total}개 (${s.todayQueue.percent}%) · 오늘 공부 ${s.studyMinutesToday}분`,
    `- 준비도(참고): ${s.readiness.score ?? "기록 부족"} (1차 ${s.readiness.firstScore ?? "-"} · 2차 ${s.readiness.secondScore ?? "-"})`,
    `- 졸업 전 오답: ${s.activeWrongCount}문항 · 복습할 카드: ${s.dueCards.count}/${s.dueCards.totalCards}장`,
    `- 마지막 백업: ${s.lastBackupAt ?? "기록 없음"}`,
    "",
    "## 오늘 큐",
    ...s.todayQueue.tasks.map(
      (t) => `- [${t.done ? "x" : " "}] ${t.title} (${t.minutes}분) — ${t.detail}`,
    ),
    "",
    "## 과락 위험 과목",
    ...(s.failRiskSubjects.length
      ? s.failRiskSubjects.map((r) => `- ${r.subject}: 정답률 ${r.accuracy}% (40% 미만)`)
      : ["- 없음"]),
    "",
    "## 과목별 정답률 (1차)",
    ...s.subjectAccuracy.map(
      (r) => `- ${r.subject}: ${r.accuracy === null ? "풀이 없음" : `${r.accuracy}%`} (${r.total}문항)`,
    ),
    "",
    "## 복습할 카드 (앞 5장)",
    ...(s.dueCards.nextFronts.length
      ? s.dueCards.nextFronts.map((f) => `- ${f}`)
      : ["- 없음"]),
    "",
    "## 최근 점수",
    ...(s.recentFirstMocks.length
      ? s.recentFirstMocks.map((m) => `- 1차 모의 ${localDateKey(m.at)}: ${m.correct}/${m.total}문항`)
      : ["- 1차 모의 기록 없음"]),
    ...(s.recentEssayGrades.length
      ? s.recentEssayGrades.map(
          (g) =>
            `- 2차 채점 ${localDateKey(g.at)} ${g.title}: ${g.total}/${g.maxTotal}점 (${g.provider}${g.referenceOnly ? ", 참고용" : ""})`,
        )
      : ["- 2차 채점 기록 없음"]),
    "",
  ];
  return lines.join("\n");
}

export function summaryToJson(s: JarvisSummary): string {
  return JSON.stringify(s, null, 2);
}
