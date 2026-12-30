"use client";

import { useEffect, useRef, useState } from "react";
import {
  saveFormDraftGuarded,
  type FormDraft,
  type FormDraftKind,
} from "@/lib/batch73";

/**
 * 작성 폼 초안 저장(배치 73) + 다중 탭 가드(배치 74).
 * - 마운트 첫 effect는 건너뛴다: 복원값(또는 빈 폼)으로 다른 탭이
 *   그 사이 쓴 초안을 덮거나 지우지 않기 위해서다.
 * - 불러온 savedAt보다 저장소가 새롭고 내용이 다르면 덮지 않고
 *   불러오기/덮기 배너를 돌려준다.
 */
export function useFormDraftSaver(input: {
  kind: FormDraftKind;
  fields: Record<string, unknown>;
  meaningful: boolean;
  editingId?: string | null;
  restoredSavedAt: string;
  applyStored: (draft: FormDraft) => void;
}): { conflictBanner: React.ReactNode; clearDraft: () => void } {
  const { kind, fields, meaningful, editingId, restoredSavedAt } = input;
  const baseSavedAtRef = useRef(restoredSavedAt);
  const skipFirstRef = useRef(true);
  const applyStoredRef = useRef(input.applyStored);
  const latestRef = useRef({ fields, meaningful, editingId });
  useEffect(() => {
    applyStoredRef.current = input.applyStored;
    latestRef.current = { fields, meaningful, editingId };
  });
  const [conflict, setConflict] = useState<FormDraft | null>(null);
  const fieldsKey = JSON.stringify(fields);

  useEffect(() => {
    if (skipFirstRef.current) {
      skipFirstRef.current = false;
      return;
    }
    const result = saveFormDraftGuarded(
      kind,
      JSON.parse(fieldsKey) as Record<string, unknown>,
      meaningful,
      editingId ?? null,
      baseSavedAtRef.current,
    );
    if (result.status === "conflict") {
      setConflict(result.stored);
    } else if (result.status === "saved") {
      baseSavedAtRef.current = result.savedAt;
      setConflict(null);
    }
  }, [kind, fieldsKey, meaningful, editingId]);

  // 등록 성공 뒤 초안 삭제도 가드를 거친다: 다른 탭이 더 최근에 쓴
  // 초안은 지우지 않고 배너로 선택하게 한다.
  const clearDraft = () => {
    const cur = latestRef.current;
    const result = saveFormDraftGuarded(
      kind, {}, false, cur.editingId ?? null, baseSavedAtRef.current,
    );
    if (result.status === "conflict") setConflict(result.stored);
    else if (result.status === "saved") baseSavedAtRef.current = "";
  };

  if (!conflict) return { conflictBanner: null, clearDraft };
  return {
    clearDraft,
    conflictBanner: (
      <div className="banner" role="alert">
        다른 탭에서 이 작성 폼 초안이 더 최근에 저장됐습니다. 지금 입력은
        아직 초안에 덮어쓰지 않았습니다.{" "}
        <button
          type="button"
          className="primary"
          onClick={() => {
            baseSavedAtRef.current = conflict.savedAt;
            setConflict(null);
            applyStoredRef.current(conflict);
          }}
        >
          다른 탭 초안 불러오기
        </button>{" "}
        <button
          type="button"
          className="ghost"
          onClick={() => {
            const cur = latestRef.current;
            const result = saveFormDraftGuarded(
              kind,
              cur.fields,
              cur.meaningful,
              cur.editingId ?? null,
              baseSavedAtRef.current,
              true,
            );
            if (result.status === "saved") baseSavedAtRef.current = result.savedAt;
            setConflict(null);
          }}
        >
          지금 입력으로 덮기
        </button>
      </div>
    ),
  };
}
