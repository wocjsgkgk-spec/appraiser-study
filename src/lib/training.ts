import { SUBJECTS_2, type EssayQuestion } from "./types.ts";

/** 초를 mm:ss (1시간 이상이면 h:mm:ss)로 표시한다. 음수는 초과 시간으로 -를 붙인다. */
export function formatClock(totalSeconds: number): string {
  const sign = totalSeconds < 0 ? "-" : "";
  const abs = Math.abs(Math.floor(totalSeconds));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${sign}${h}:${mm}:${ss}` : `${sign}${mm}:${ss}`;
}

export interface TimerState {
  elapsedSeconds: number;
  remainingSeconds: number; // 음수면 초과
  overtimeSeconds: number;
  /** 0~1, 제한 시간 대비 경과 비율 (초과해도 1에서 멈춤) */
  progress: number;
  finished: boolean;
  /** 남은 시간이 제한의 10% 이하(최소 60초)면 경고 */
  warning: boolean;
}

export function timerState(limitSeconds: number, elapsedSeconds: number): TimerState {
  const limit = Math.max(0, limitSeconds);
  const elapsed = Math.max(0, elapsedSeconds);
  const remaining = limit - elapsed;
  return {
    elapsedSeconds: elapsed,
    remainingSeconds: remaining,
    overtimeSeconds: Math.max(0, -remaining),
    progress: limit === 0 ? 1 : Math.min(1, elapsed / limit),
    finished: limit > 0 && remaining <= 0,
    warning: limit > 0 && remaining > 0 && remaining <= Math.max(60, limit * 0.1),
  };
}

export interface AnswerVolume {
  charsWithSpace: number;
  charsNoSpace: number;
  paragraphs: number;
  /** 배점 기준 권장 분량(공백 제외). 배점 1점당 약 40자 가이드 */
  targetChars: number;
  /** 권장 분량 대비 비율 0~ (1이면 도달) */
  targetRatio: number;
  charsPerMinute: number | null;
}

export function answerVolume(
  text: string,
  maxScore: number,
  elapsedSeconds?: number,
): AnswerVolume {
  const charsNoSpace = text.replace(/\s/g, "").length;
  const targetChars = Math.max(200, Math.round(maxScore * 40));
  return {
    charsWithSpace: text.length,
    charsNoSpace,
    paragraphs: text.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length,
    targetChars,
    targetRatio: targetChars === 0 ? 0 : charsNoSpace / targetChars,
    charsPerMinute:
      elapsedSeconds && elapsedSeconds >= 30
        ? Math.round((charsNoSpace / elapsedSeconds) * 60)
        : null,
  };
}

/**
 * 2차 모의고사 문항 선정: 과목(실무·이론·보상법규)별로 1문항씩 골라
 * 과목 균형을 맞춘다. seed로 결정적으로 고른다.
 */
export function pickEssayMock(essays: EssayQuestion[], seed = 1): EssayQuestion[] {
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const picked: EssayQuestion[] = [];
  for (const subject of SUBJECTS_2) {
    const mine = essays
      .filter((e) => e.subject === subject)
      .map((e) => ({ e, r: rand() }))
      .sort((a, b) => a.r - b.r);
    if (mine[0]) picked.push(mine[0].e);
  }
  // 과목이 한쪽에 몰린 경우에도 최소 1문항은 보장
  if (picked.length === 0 && essays.length > 0) picked.push(essays[0]);
  return picked;
}

export const ESSAY_TIME_PRESETS = [
  { label: "30분 (단문 훈련)", minutes: 30 },
  { label: "50분 (1문항)", minutes: 50 },
  { label: "100분 (2문항)", minutes: 100 },
  { label: "120분 (실전)", minutes: 120 },
] as const;
