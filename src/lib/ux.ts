// UI/UX 보조 순수 함수: 다음 할 일과 남은 예상 시간 계산.
import type { QueueTask } from "./queue";

/** 오늘 큐에서 아직 끝나지 않은 첫 항목 (히어로 "바로 시작" 버튼용) */
export function nextUndoneTask(queue: QueueTask[]): QueueTask | undefined {
  return queue.find((t) => !t.done);
}

/** 끝나지 않은 항목들의 예상 시간 합계(분) */
export function remainingMinutes(queue: QueueTask[]): number {
  return queue.filter((t) => !t.done).reduce((sum, t) => sum + Math.max(0, t.minutes), 0);
}

/** 분을 사람이 읽기 쉬운 표기로: 45분 / 1시간 / 1시간 20분 */
export function formatMinutes(total: number): string {
  const m = Math.max(0, Math.round(total));
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h}시간` : `${h}시간 ${rest}분`;
}
