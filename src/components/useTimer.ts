"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { timerState, type TimerState } from "@/lib/training";

/**
 * 답안 훈련 타이머 훅. 시작/일시정지/재개/초기화를 지원하고
 * 제한 시간 도달 시 onFinish를 한 번 호출한다(자동 제출용).
 */
export function useTimer(limitSeconds: number, onFinish?: () => void) {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startedAt = useRef<number | null>(null);
  const accumulated = useRef(0);
  const finishedFired = useRef(false);
  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (startedAt.current !== null) {
        setElapsed(accumulated.current + (Date.now() - startedAt.current) / 1000);
      }
    };
    const id = setInterval(tick, 250);
    // 숨은 탭에서는 interval이 최대 1분까지 늦어져 자동 제출이 밀린다.
    // 탭으로 돌아오는 즉시 경과를 다시 계산해 종료를 판정한다(배치 27).
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [running]);

  const state: TimerState = timerState(limitSeconds, elapsed);

  useEffect(() => {
    if (running && state.finished && !finishedFired.current) {
      finishedFired.current = true;
      onFinishRef.current?.();
    }
  }, [running, state.finished]);

  const start = useCallback(() => {
    if (startedAt.current === null) startedAt.current = Date.now();
    setRunning(true);
  }, []);

  const pause = useCallback(() => {
    if (startedAt.current !== null) {
      accumulated.current += (Date.now() - startedAt.current) / 1000;
      startedAt.current = null;
      setElapsed(accumulated.current);
    }
    setRunning(false);
  }, []);

  const reset = useCallback(() => {
    accumulated.current = 0;
    startedAt.current = null;
    finishedFired.current = false;
    setElapsed(0);
    setRunning(false);
  }, []);

  /** 제출 시점의 정확한 경과 초 */
  const elapsedNow = useCallback(() => {
    const extra =
      startedAt.current !== null ? (Date.now() - startedAt.current) / 1000 : 0;
    return Math.round(accumulated.current + extra);
  }, []);

  return { elapsed: Math.floor(elapsed), running, state, start, pause, reset, elapsedNow };
}
