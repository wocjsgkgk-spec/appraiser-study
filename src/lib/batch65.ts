/**
 * 배치 65 (코드 담당 A): 저장·동기화 경합 수정 순수 로직.
 *
 * 점검에서 확인한 결함:
 * - P0-1 동기화 다운로드·가져오기·스냅샷 복원이 클릭 시점 state로
 *   병합·보관·교체해, fetch/파일 읽기/확인 창을 기다리는 동안 생긴
 *   기록이 교체로 사라졌다.
 * - P0-2 다중 탭 reloadLatest가 IndexedDB 읽기를 기다리는 동안 생긴
 *   로컬 변경을 읽어 온 옛 본으로 덮었다.
 * - P1-1 매 update마다 전체 상태(약 5.5MB)를 JSON.stringify(약 25ms)
 *   해 입력 키마다 메인 스레드가 멈췄고, IndexedDB 실패 시
 *   localStorage 폴백은 쿼터 초과로 사실상 동작하지 않았다.
 * - P1-2 동기화 병합에서 팩 지문이 원격(옛) 우선이라 이 기기의 최신
 *   지문이 덮여 팩 갱신 판정이 어긋날 수 있었다.
 *
 * 저장 디바운스의 유실 구간(정직한 한계):
 * 변경은 trailing 400ms 동안 모아 한 번만 직렬화·저장한다. 탭을
 * 숨기거나(visibilitychange hidden) 페이지를 떠날 때(pagehide)
 * flush해 즉시 저장을 시작하지만, 강제 종료·브라우저 크래시·전원
 * 차단처럼 flush 기회 자체가 없으면 마지막 400ms 안팎의 변경과,
 * flush를 시작했더라도 IndexedDB 쓰기가 끝나기 전에 프로세스가
 * 죽은 경우 그 쓰기분은 사라질 수 있다. 교체 작업(동기화
 * 다운로드·가져오기·복원)은 immediate 플래그로 디바운스를 건너뛰어
 * 이 구간을 줄인다.
 */

/** 저장 디바운스 trailing 지연(ms). 입력 키마다 전체 직렬화를 막는다. */
export const SAVE_DEBOUNCE_MS = 400;

/** reloadLatest 세대 가드 재시도 상한(최초 시도 포함). */
export const RELOAD_MAX_ATTEMPTS = 3;

/**
 * IndexedDB 저장 실패 + localStorage 폴백까지 실패했을 때의 안내.
 * 팩 적용 상태 JSON은 약 6.76MB로 localStorage 쿼터(약 5MB)를 넘어
 * 폴백이 사실상 동작하지 않으므로, 저장된 것처럼 말하지 않는다.
 */
export const STORAGE_FAILURE_MESSAGE =
  "브라우저 저장에 실패했습니다. IndexedDB에 쓰지 못했고 localStorage에도 공간이 부족해 폴백 저장도 하지 못했습니다. 백업·사용량 탭에서 지금 JSON을 내보내 보관하세요. 이 화면을 닫으면 최근 기록이 사라질 수 있습니다.";

export interface DebounceTimerApi {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
}

const defaultTimers: DebounceTimerApi = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
};

export interface DebouncedSaver<T> {
  /** trailing 디바운스로 저장을 예약한다. immediate면 지금 바로 저장한다. */
  schedule: (value: T, options?: { immediate?: boolean }) => void;
  /** 예약된 저장이 있으면 타이머를 취소하고 지금 저장한다. */
  flush: () => void;
  /** 예약된 저장을 버린다(다른 탭 최신본을 불러올 때 옛 본 덮기 방지). */
  cancel: () => void;
  hasPending: () => boolean;
}

/**
 * trailing 디바운스 저장기. 값은 참조만 들고 있다가 flush 시점에
 * save 콜백이 직렬화하므로, 예약 자체는 전체 JSON.stringify를
 * 일으키지 않는다. save 콜백 안에서 다시 schedule해도 안전하다
 * (pending을 먼저 비우고 호출한다).
 */
export function createDebouncedSaver<T>(
  save: (value: T) => void,
  delayMs: number = SAVE_DEBOUNCE_MS,
  timers: DebounceTimerApi = defaultTimers,
): DebouncedSaver<T> {
  let pending: { value: T } | null = null;
  let timer: unknown = null;

  const clearTimer = () => {
    if (timer !== null) {
      timers.clearTimeout(timer);
      timer = null;
    }
  };

  const flush = () => {
    clearTimer();
    if (!pending) return;
    const { value } = pending;
    pending = null;
    save(value);
  };

  return {
    schedule(value, options) {
      pending = { value };
      clearTimer();
      if (options?.immediate) {
        flush();
        return;
      }
      timer = timers.setTimeout(() => {
        timer = null;
        flush();
      }, delayMs);
    },
    flush,
    cancel() {
      clearTimer();
      pending = null;
    },
    hasPending: () => pending !== null,
  };
}

export type ReloadGuardDecision = "apply" | "retry" | "abort";

/**
 * reloadLatest 세대 가드 판정.
 * 읽기를 시작할 때 캡처한 로컬 세대(revision)와 완료 시점 세대가
 * 같으면 읽어 온 본을 적용해도 된다. 다르면 기다리는 동안 로컬
 * 변경이 생긴 것이므로, 상한 안에서는 다시 읽고(retry), 상한을
 * 넘기면 적용을 중단해(abort) 로컬 변경을 지키고 배너로 알린다.
 */
export function reloadGuardDecision(
  capturedRevision: number,
  currentRevision: number,
  attempt: number,
  maxAttempts: number = RELOAD_MAX_ATTEMPTS,
): ReloadGuardDecision {
  if (capturedRevision === currentRevision) return "apply";
  return attempt + 1 < maxAttempts ? "retry" : "abort";
}

/**
 * 팩 지문 병합은 이 기기(로컬) 우선이다.
 * 지문은 "이 기기에 들어 있는 팩 항목 내용"의 기록이라, 옛 원격
 * 지문이 로컬 최신 지문을 덮으면 사용자가 고치지 않은 항목을
 * 수정본으로 오판해 팩 갱신이 멈춘다. 원격에만 있는 지문은 남긴다.
 */
export function mergePackFingerprints(
  local: Record<string, string> | undefined,
  remote: Record<string, string> | undefined,
): Record<string, string> {
  return { ...(remote ?? {}), ...(local ?? {}) };
}

export interface ReplacePlan<T> {
  /** 교체 직전 최신 상태. 스냅샷 보관의 기준이다. */
  snapshotSource: T;
  /** 최신 상태를 기준으로 다시 병합·구성한 교체 결과. */
  next: T;
  /** 클릭/확인 시점 상태와 적용 시점 최신 상태가 다른지. */
  changedDuringWait: boolean;
}

/**
 * 교체 작업(동기화 다운로드·가져오기·복원)의 적용 계획.
 * 클릭 시점 상태(base)가 아니라 함수형 업데이트가 받는 적용 시점
 * 최신 상태(latest)로 build를 실행하고, 스냅샷도 latest 기준으로
 * 잡는다. base는 "기다리는 동안 바뀌었는지"를 안내 문구에 반영하는
 * 용도로만 쓴다.
 */
export function planReplace<T>(
  base: T,
  latest: T,
  build: (latest: T) => T,
): ReplacePlan<T> {
  return {
    snapshotSource: latest,
    next: build(latest),
    changedDuringWait: latest !== base,
  };
}
