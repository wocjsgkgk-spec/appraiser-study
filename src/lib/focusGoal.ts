// 오늘 한 줄 목표: 날짜별로 저장하는 짧은 다짐 문장.
export function normalizeFocusGoal(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 80);
}

export function focusGoalKey(today: string): string {
  return `appraiser-focus-goal-${today}`;
}

export function focusHeadline(done: number, total: number): string {
  if (total === 0) return "오늘 큐가 비어 있습니다. 가볍게 복습부터 시작하세요.";
  if (done === total) return "오늘 큐를 모두 마쳤습니다. 수고하셨습니다.";
  if (done === 0) return "첫 항목부터 차근차근 시작하면 됩니다.";
  return `${total - done}개만 더 하면 오늘 큐가 끝납니다.`;
}
