"use client";

import { useRef, useState } from "react";
import { answerVolume, ESSAY_TIME_PRESETS, formatClock } from "@/lib/training";
import {
  draftSavedLabel,
  HANDWRITTEN_DRAFT_KEY,
  markEssayDraftDiscarded,
  parseEssayDraftMap,
  parseHandwrittenDraftMap,
  removeEssayDraft,
  removeHandwrittenDraft,
  upsertEssayDraft,
} from "@/lib/draft";
import { deleteHandwrittenFiles } from "@/lib/idbStore";

const DRAFT_KEY = "appraiser-study-essay-draft-v1";
const LAST_ESSAY_KEY = "appraiser-study-last-essay-v1";
import EssayMock from "./EssayMock";
import GradeView from "./GradeView";
import HandwrittenPanel, {
  type HandwrittenGradePayload,
  type MemoEditing,
} from "./HandwrittenPanel";
import TimerBar from "./TimerBar";
import { useTimer } from "./useTimer";
import {
  SUBJECTS_2,
  type AnswerInputMode,
  type AppState,
  type Axis,
  type PageMemo,
  type PageStroke,
  type RubricItem,
  type Subject2,
} from "@/lib/types";
import { formatBytes, sortPageMemos } from "@/lib/handwriting";
import { gradeVariance, missingToCards } from "@/lib/grading";
import { PROMPT_VARIANTS, type PromptVariantId } from "@/lib/promptLab";
import { todayKey } from "@/lib/cards";
import { finalGradeTotal } from "@/lib/score";
import { outlineScaffold } from "@/lib/ops";
import {
  ANNOTATION_LABEL,
  AXIS_LABEL,
  gradeEssayViaApi,
  uid,
  type Updater,
} from "./shared";
import { addPackTombstone, type SearchTarget } from "@/lib/batch48";
import { clearFormDraft, loadFormDraft, saveFormDraftGuarded, type FormDraft } from "@/lib/batch73";
import { useFormDraftSaver } from "./useFormDraft";
import {
  draftWriteDecision, modelDraftMeaningful, parseModelDraft,
  shouldClearDraftAfterGrade,
} from "@/lib/batch74";
import {
  DEFAULT_ESSAY_FILTER,
  essayTopicSnippet,
  essayYears,
  filterEssays,
  sortEssaysForPicker,
  type EssayFilter,
  type EssaySourceFilter,
} from "@/lib/batch64";

interface RubricDraft {
  name: string;
  maxScore: number;
  axis: Axis;
  keywords: string;
  legalBasis: string;
}

export default function EssayTab({
  state,
  update,
  searchTarget,
}: {
  state: AppState;
  update: Updater;
  searchTarget?: SearchTarget | null;
}) {
  // 배치 64: 마지막으로 보던 문항을 기억해 탭 복귀 시 샘플로 리셋되지 않게 한다.
  const [essayId, setEssayId] = useState(() => {
    if (typeof window !== "undefined") {
      const remembered = localStorage.getItem(LAST_ESSAY_KEY);
      if (remembered && state.essays.some((e) => e.id === remembered)) return remembered;
    }
    return state.essays[0]?.id ?? "";
  });
  const [essayFilter, setEssayFilter] = useState<EssayFilter>(DEFAULT_ESSAY_FILTER);
  const [answerText, setAnswerText] = useState(() => {
    if (typeof window === "undefined") return "";
    const map = parseEssayDraftMap(localStorage.getItem(DRAFT_KEY));
    return map[essayId]?.text ?? "";
  });
  const [draftError, setDraftError] = useState("");
  const [grading, setGrading] = useState(false);
  const [promptVariant, setPromptVariant] = useState<PromptVariantId>("balanced");
  const [note, setNote] = useState("");
  const [restoredForm] = useState(() => loadFormDraft("essay"));
  const [showForm, setShowForm] = useState(Boolean(restoredForm));
  const parseEssayForm = (fields: Record<string, unknown>) => {
    const s = (k: string) => (typeof fields[k] === "string" ? (fields[k] as string) : "");
    return {
      subject: (SUBJECTS_2 as readonly string[]).includes(s("subject")) ? (s("subject") as Subject2) : ("감정평가 및 보상법규" as Subject2),
      title: s("title"), prompt: s("prompt"), modelAnswer: s("modelAnswer"),
    };
  };
  const [form, setForm] = useState(() => parseEssayForm(restoredForm?.fields ?? {}));
  // 배치 74: 모범답안 편집 초안(batch73 "model" 종류). 현재 문항
  // 초안이면 편집기를 열어 복원하고, 다른 문항 초안은 배너로 알린다.
  const [initialModelDraft] = useState(() => parseModelDraft(loadFormDraft("model")));
  const [modelDraft, setModelDraft] = useState<string | null>(
    initialModelDraft && initialModelDraft.editingId === essayId ? initialModelDraft.text : null,
  );
  const [modelBase, setModelBase] = useState(
    initialModelDraft && initialModelDraft.editingId === essayId ? initialModelDraft.base : "",
  );
  const [modelBaseWarning, setModelBaseWarning] = useState(
    Boolean(initialModelDraft && initialModelDraft.editingId === essayId &&
      initialModelDraft.base !== (state.essays.find((e) => e.id === essayId)?.modelAnswer ?? "")),
  );
  const [modelConflict, setModelConflict] = useState<FormDraft | null>(null);
  const [otherModelDraftId, setOtherModelDraftId] = useState<string | null>(
    initialModelDraft && initialModelDraft.editingId !== essayId &&
    state.essays.some((e) => e.id === initialModelDraft.editingId)
      ? initialModelDraft.editingId : null,
  );
  const modelBaseSavedAtRef = useRef(
    initialModelDraft && initialModelDraft.editingId === essayId ? initialModelDraft.savedAt : "",
  );
  const parseRubricDrafts = (fields: Record<string, unknown>): RubricDraft[] => {
    const rows = fields.rubricDrafts;
    if (Array.isArray(rows) && rows.length > 0) {
      return rows.slice(0, 30).map((r) => {
        const o = (r ?? {}) as Record<string, unknown>;
        return {
          name: typeof o.name === "string" ? o.name : "",
          maxScore: typeof o.maxScore === "number" ? o.maxScore : 10,
          axis: o.axis === "ai" ? "ai" as const : "law" as const,
          keywords: typeof o.keywords === "string" ? o.keywords : "",
          legalBasis: typeof o.legalBasis === "string" ? o.legalBasis : "",
        };
      });
    }
    return [{ name: "", maxScore: 10, axis: "law", keywords: "", legalBasis: "" }];
  };
  const [rubricDrafts, setRubricDrafts] = useState<RubricDraft[]>(
    () => parseRubricDrafts(restoredForm?.fields ?? {}),
  );
  const { conflictBanner: formConflictBanner, clearDraft: clearFormDraftGuarded } = useFormDraftSaver({
    kind: "essay",
    fields: { ...form, rubricDrafts },
    meaningful: Boolean(form.title.trim() || form.prompt.trim() || form.modelAnswer.trim()
      || rubricDrafts.some((r) => r.name.trim() || r.keywords.trim() || r.legalBasis.trim())),
    restoredSavedAt: restoredForm?.savedAt ?? "",
    applyStored: (draft) => {
      setForm(parseEssayForm(draft.fields));
      setRubricDrafts(parseRubricDrafts(draft.fields));
      setShowForm(true);
    },
  });

  // 기본 흐름은 자필 답안 업로드, 컴퓨터 작성도 유지한다.
  const [inputMode, setInputMode] = useState<AnswerInputMode>("handwritten");
  const [memoEditing, setMemoEditing] = useState<MemoEditing | null>(null);

  const [limitMinutes, setLimitMinutes] = useState(50);
  const [autoSubmit, setAutoSubmit] = useState(false);
  const timer = useTimer(limitMinutes * 60, () => {
    if (!autoSubmit) return;
    if (inputMode === "typed") {
      void grade();
    } else {
      setNote("제한 시간이 끝났습니다. 자필 답안을 스캔·촬영해 올려 채점하세요.");
    }
  });

  const [draftSavedAt, setDraftSavedAt] = useState(() => {
    if (typeof window === "undefined") return "";
    const map = parseEssayDraftMap(localStorage.getItem(DRAFT_KEY));
    return map[essayId]?.savedAt ?? "";
  });
  const [viewAnswerId, setViewAnswerId] = useState<string | null>(null);
  // 배치 74: 다중 탭 답안 초안 가드. 불러온 savedAt을 기준으로
  // 저장소가 더 새로우면 덮지 않고 배너로 선택하게 한다.
  const answerBaseSavedAtRef = useRef(draftSavedAt);
  const [answerConflict, setAnswerConflict] = useState<{ text: string; savedAt: string } | null>(null);
  const pendingAnswerRef = useRef<Record<string, { text: string; conflict: { text: string; savedAt: string } }>>({});
  // 모범답안 충돌 중 문항을 떠나도 내 입력을 잃지 않게 보관한다.
  const pendingModelRef = useRef<Record<string, { text: string; base: string }>>({});

  const essay = state.essays.find((e) => e.id === essayId) ?? state.essays[0];

  /** 모범답안 초안을 동기 저장한다(배치 74). 다른 탭이 더 새로우면 conflict. */
  function persistModelDraft(text: string, base: string, forEssayId: string, force = false) {
    const result = saveFormDraftGuarded(
      "model", { text, base }, modelDraftMeaningful(text, base),
      forEssayId, modelBaseSavedAtRef.current, force,
    );
    if (result.status === "conflict") setModelConflict(result.stored);
    else if (result.status === "saved") {
      modelBaseSavedAtRef.current = result.savedAt;
      setModelConflict(null);
    }
    return result;
  }

  /** 대상 문항의 모범답안 초안을 복원하거나 편집기를 비운다. */
  function restoreModelDraftFor(targetId: string) {
    const stored = parseModelDraft(loadFormDraft("model"));
    const pending = pendingModelRef.current[targetId];
    if (pending) {
      const target = state.essays.find((e) => e.id === targetId);
      setModelDraft(pending.text);
      setModelBase(pending.base);
      setModelBaseWarning(pending.base !== (target?.modelAnswer ?? ""));
      modelBaseSavedAtRef.current = "";
      setOtherModelDraftId(null);
      if (stored) {
        const raw = loadFormDraft("model");
        if (raw) setModelConflict(raw);
      }
      return;
    }
    if (stored && stored.editingId === targetId) {
      const target = state.essays.find((e) => e.id === targetId);
      setModelDraft(stored.text);
      setModelBase(stored.base);
      setModelBaseWarning(stored.base !== (target?.modelAnswer ?? ""));
      modelBaseSavedAtRef.current = stored.savedAt;
      setOtherModelDraftId(null);
    } else {
      setModelDraft(null);
      setModelBase("");
      setModelBaseWarning(false);
      modelBaseSavedAtRef.current = "";
      setOtherModelDraftId(
        stored && state.essays.some((e) => e.id === stored.editingId)
          ? stored.editingId : null,
      );
      if (stored && !state.essays.some((e) => e.id === stored.editingId)) {
        clearFormDraft("model");
      }
    }
    setModelConflict(null);
  }

  /** 문항 전환 공통: 현재 모범답안·답안 충돌 초안을 지키고 대상 초안을 복원한다. */
  function applyEssaySwitch(id: string, opts?: { skipPersistModel?: boolean }) {
    if (essay && modelDraft !== null && !opts?.skipPersistModel) {
      const result = persistModelDraft(modelDraft, modelBase, essay.id);
      if (result.status === "conflict") {
        pendingModelRef.current[essay.id] = { text: modelDraft, base: modelBase };
      } else {
        delete pendingModelRef.current[essay.id];
      }
    }
    if (essay && answerConflict) {
      pendingAnswerRef.current[essay.id] = { text: answerText, conflict: answerConflict };
    }
    setEssayId(id);
    setViewAnswerId(null);
    setMemoEditing(null);
    restoreModelDraftFor(id);
    const pending = pendingAnswerRef.current[id];
    if (pending) {
      setAnswerText(pending.text);
      setAnswerConflict(pending.conflict);
      answerBaseSavedAtRef.current = "";
      setDraftSavedAt(pending.conflict.savedAt);
    } else {
      const draft = parseEssayDraftMap(localStorage.getItem(DRAFT_KEY))[id];
      setAnswerText(draft?.text ?? "");
      setDraftSavedAt(draft?.savedAt ?? "");
      answerBaseSavedAtRef.current = draft?.savedAt ?? "";
      setAnswerConflict(null);
    }
    setDraftError("");
  }

  // 배치 48: 검색 결과에서 오면 그 문항을 선택한다(초안 복원 포함).
  // 배치 74: 검색 점프도 현재 초안을 저장하고 대상 초안을 복원한다(오염 차단).
  const [seenTargetNonce, setSeenTargetNonce] = useState(0);
  if (searchTarget && searchTarget.tab === "essay" && seenTargetNonce !== searchTarget.nonce) {
    setSeenTargetNonce(searchTarget.nonce);
    if (state.essays.some((e) => e.id === searchTarget.id) && essayId !== searchTarget.id) {
      applyEssaySwitch(searchTarget.id);
    }
  }

  /** 답안 입력 + 문항별 임시저장 (탭 이동·새로고침·문항 전환에도 유지, 배치 27) */
  function applyAnswerText(text: string, force = false) {
    setAnswerText(text);
    if (!essay) return;
    const savedAt = new Date().toISOString();
    try {
      const map = parseEssayDraftMap(localStorage.getItem(DRAFT_KEY));
      const stored = map[essay.id];
      // 배치 74: 다른 탭이 더 최근에 쓴 초안은 덮지 않는다.
      if (!force && draftWriteDecision({
        baseSavedAt: answerBaseSavedAtRef.current,
        storedSavedAt: stored?.savedAt ?? "",
        storedContent: stored?.text ?? "",
        nextContent: text,
      }) === "conflict" && stored) {
        setAnswerConflict({ text: stored.text, savedAt: stored.savedAt });
        return;
      }
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify(upsertEssayDraft(map, essay.id, text, savedAt)),
      );
      answerBaseSavedAtRef.current = text.trim() ? savedAt : "";
      setDraftSavedAt(text.trim() ? savedAt : "");
      setAnswerConflict(null);
      delete pendingAnswerRef.current[essay.id];
      setDraftError("");
    } catch {
      // 저장 실패를 숨기지 않는다. 작성은 계속하되 백업을 권한다.
      setDraftError("임시저장에 실패했습니다(브라우저 공간 부족 등). 답안을 복사해 따로 보관하세요.");
    }
  }

  /** 문항 전환 시 그 문항의 임시저장 답안을 복원한다. 다른 문항 초안은 남는다. */
  function switchEssay(id: string) {
    try { localStorage.setItem(LAST_ESSAY_KEY, id); } catch { /* 무시 */ }
    applyEssaySwitch(id);
  }
  const myAnswers = essay
    ? state.answers.filter((a) => a.essayId === essay.id)
    : [];
  const latest = myAnswers[myAnswers.length - 1];

  /** 컴퓨터 작성(인자 없음)과 자필 업로드(payload) 모두 같은 채점 흐름을 쓴다. */
  async function grade(handwritten?: HandwrittenGradePayload) {
    const text = handwritten ? handwritten.text : answerText;
    if (!essay || !text.trim() || grading) return;
    setGrading(true);
    setNote("");
    // 배치 74: 채점 중 수정한 초안을 완료 시점에 지우지 않기 위한 기준.
    const gradedEssayId = essay.id;
    const handwrittenDraftSavedAtAtStart = handwritten
      ? parseHandwrittenDraftMap(localStorage.getItem(HANDWRITTEN_DRAFT_KEY))[essay.id]?.savedAt ?? ""
      : "";
    let keptEditedDraft = false;
    const seconds = timer.elapsedNow();
    const timed = seconds > 0;
    if (timed) timer.pause();
    try {
      const data = await gradeEssayViaApi(essay, text, promptVariant);
      const usage = data.usage;
      const recordId = uid();
      update((s) => ({
        ...s,
        answers: [
          ...s.answers,
          {
            id: recordId,
            essayId: essay.id,
            text,
            createdAt: new Date().toISOString(),
            grade: data.grade,
            inputMode: handwritten ? ("handwritten" as const) : ("typed" as const),
            ...(handwritten
              ? {
                  file: handwritten.file,
                  pageMemos:
                    handwritten.pageMemos.length > 0
                      ? handwritten.pageMemos
                      : undefined,
                  pageStrokes:
                    handwritten.pageStrokes.length > 0
                      ? handwritten.pageStrokes
                      : undefined,
                }
              : {}),
            ...(timed
              ? { seconds, limitSeconds: limitMinutes * 60, mode: "timed" as const }
              : { mode: "free" as const }),
          },
        ],
        usage: usage
          ? [
              ...s.usage,
              {
                id: uid(),
                at: new Date().toISOString(),
                provider: usage.provider,
                tokensIn: usage.tokensIn,
                tokensOut: usage.tokensOut,
              },
            ]
          : s.usage,
      }));
      if (!handwritten) {
        // 배치 74: 채점 시작 텍스트와 완료 시점 초안이 같을 때만 지운다.
        // 채점 중 고친 답안은 초안으로 남긴다.
        try {
          const map = parseEssayDraftMap(localStorage.getItem(DRAFT_KEY));
          const currentDraftText = map[gradedEssayId]?.text ?? "";
          if (shouldClearDraftAfterGrade(text, currentDraftText)) {
            localStorage.setItem(DRAFT_KEY, JSON.stringify(
              upsertEssayDraft(map, gradedEssayId, "", new Date().toISOString()),
            ));
            if (essayId === gradedEssayId) {
              answerBaseSavedAtRef.current = "";
              setDraftSavedAt("");
            }
          } else {
            keptEditedDraft = true;
          }
        } catch { /* 채점 기록이 이미 저장됐으므로 초안 정리 실패는 무시 */ }
      } else {
        // 채점 기록에 전사·메모·펜 획이 저장됐으므로 자필 초안은 비운다.
        // 단, 채점 중 전사·메모를 고쳐 초안이 새로 저장됐으면 남긴다(배치 74).
        try {
          const map = parseHandwrittenDraftMap(localStorage.getItem(HANDWRITTEN_DRAFT_KEY));
          const current = map[gradedEssayId];
          if (!current || current.savedAt === handwrittenDraftSavedAtAtStart) {
            localStorage.setItem(HANDWRITTEN_DRAFT_KEY, JSON.stringify(
              removeHandwrittenDraft(map, gradedEssayId),
            ));
          } else {
            keptEditedDraft = true;
          }
        } catch { /* 채점 기록이 이미 저장됐으므로 초안 정리 실패는 무시 */ }
        // 채점 후에도 페이지 위에서 메모·펜 획을 이어 붙여 이 기록에 저장할 수 있게 한다.
        setMemoEditing({
          recordId,
          memos: handwritten.pageMemos,
          strokes: handwritten.pageStrokes,
          fileName: handwritten.file.name,
          source: "graded",
        });
      }
      setViewAnswerId(recordId);
      if (keptEditedDraft) {
        setNote("채점 중 수정한 답안은 초안으로 남겼습니다. 채점된 답안과 다릅니다.");
      } else if (data.note) setNote(data.note);
      if (timed && !keptEditedDraft) {
        setNote(
          `답안 훈련 기록: ${formatClock(seconds)} 소요 (제한 ${limitMinutes}분). 첨삭 채점 결과를 아래에서 확인하세요.`,
        );
      }
    } catch (e) {
      setNote(e instanceof Error ? e.message : "채점 요청 중 오류가 발생했습니다.");
    } finally {
      setGrading(false);
    }
  }

  /** 채점 후 페이지 위에서 고친 첨삭 메모·펜 획을 기존 답안 기록에 저장한다. */
  function savePageMemos(recordId: string, memos: PageMemo[], strokes: PageStroke[]) {
    update((s) => ({
      ...s,
      answers: s.answers.map((a) =>
        a.id === recordId
          ? {
              ...a,
              pageMemos: memos.length > 0 ? memos : undefined,
              pageStrokes: strokes.length > 0 ? strokes : undefined,
            }
          : a,
      ),
    }));
  }

  function addEssay() {
    const rubric: RubricItem[] = rubricDrafts
      .filter((r) => r.name.trim())
      .map((r, i) => ({
        id: `r${i + 1}-${uid()}`,
        name: r.name.trim(),
        maxScore: Math.max(1, r.maxScore),
        axis: r.axis,
        keywords: r.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        legalBasis: r.legalBasis.trim() || undefined,
      }));
    if (!form.title.trim() || !form.prompt.trim() || rubric.length === 0) return;
    const id = uid();
    update((s) => ({
      ...s,
      essays: [
        ...s.essays,
        {
          id,
          subject: form.subject,
          title: form.title.trim(),
          prompt: form.prompt.trim(),
          rubric,
          modelAnswer: form.modelAnswer.trim() || undefined,
          source: "user",
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setEssayId(id);
    setAnswerText("");
    setDraftSavedAt("");
    answerBaseSavedAtRef.current = "";
    setAnswerConflict(null);
    setModelDraft(null);
    setModelBase("");
    setModelBaseWarning(false);
    setMemoEditing(null);
    clearFormDraftGuarded();
    setForm({ ...form, title: "", prompt: "", modelAnswer: "" });
    setRubricDrafts([{ name: "", maxScore: 10, axis: "law", keywords: "", legalBasis: "" }]);
    setShowForm(false);
  }

  return (
    <section className="tab-section">
      <h2>2차 논술</h2>
      {formConflictBanner}
      {otherModelDraftId && (
        <div className="banner" role="status">
          다른 문항의 모범답안 편집 초안이 보관돼 있습니다.{" "}
          <button type="button" className="primary" onClick={() => switchEssay(otherModelDraftId)}>
            그 문항으로 이동해 초안 복원
          </button>
        </div>
      )}
      {answerConflict && (
        <div className="banner" role="alert">
          다른 탭에서 이 문항 답안 초안이 더 최근에 저장됐습니다. 지금 입력은
          아직 초안에 덮어쓰지 않았습니다.{" "}
          <button type="button" className="primary" onClick={() => {
            setAnswerText(answerConflict.text);
            answerBaseSavedAtRef.current = answerConflict.savedAt;
            setDraftSavedAt(answerConflict.savedAt);
            setAnswerConflict(null);
            if (essay) delete pendingAnswerRef.current[essay.id];
          }}>다른 탭 초안 불러오기</button>{" "}
          <button type="button" className="ghost" onClick={() => applyAnswerText(answerText, true)}>
            지금 입력으로 덮기
          </button>
        </div>
      )}
      {/* 기본 흐름은 자필 답안 업로드다. 모의고사는 아래로 내리고
          문항 선택부터 바로 보이게 한다(배치 36). */}
      {(() => {
        // 배치 64: 225개 단일 select를 과목·출처·연도·미답변 필터로 좁힌다.
        const answeredIds = new Set(state.answers.map((a) => a.essayId));
        const filtered = sortEssaysForPicker(filterEssays(state.essays, essayFilter, answeredIds));
        const years = essayYears(state.essays);
        return (
          <div className="row essay-picker">
            <select
              aria-label="논술 문항 과목 필터"
              value={essayFilter.subject}
              onChange={(e) => setEssayFilter({ ...essayFilter, subject: e.target.value })}
            >
              <option value="all">전 과목</option>
              {SUBJECTS_2.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="논술 문항 출처 필터"
              value={essayFilter.source}
              onChange={(e) => setEssayFilter({ ...essayFilter, source: e.target.value as EssaySourceFilter })}
            >
              <option value="all">공식·연습·내 문항</option>
              <option value="official">공식 기출만</option>
              <option value="sample">연습 문항만</option>
              <option value="user">내 문항만</option>
            </select>
            <select
              aria-label="논술 문항 연도 필터"
              value={essayFilter.year}
              onChange={(e) => setEssayFilter({ ...essayFilter, year: e.target.value })}
            >
              <option value="all">전 연도</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>{y}년</option>
              ))}
            </select>
            <label className="check-label">
              <input
                type="checkbox"
                checked={essayFilter.unansweredOnly}
                onChange={(e) => setEssayFilter({ ...essayFilter, unansweredOnly: e.target.checked })}
              />{" "}
              <span>미답변만</span>
            </label>
            <select
              aria-label="논술 문항 선택"
              title={essay ? `[${essay.subject}] ${essay.title}` : "논술 문항 선택"}
              style={{ maxWidth: 560 }}
              value={essay?.id ?? ""}
              onChange={(e) => switchEssay(e.target.value)}
            >
              {filtered.map((e) => (
                <option key={e.id} value={e.id}>
                  [{e.subject}] {e.title}
                  {e.source === "official" ? ` — ${essayTopicSnippet(e.prompt)}` : ""}
                </option>
              ))}
            </select>
            <span className="muted">{filtered.length}문항</span>
            <button className="ghost" onClick={() => setShowForm((v) => !v)}>
              문제·채점기준표 등록
            </button>
          </div>
        );
      })()}
      {essay?.source === "official" ? (
        <p className="muted"><span className="badge law">공식 기출</span> {essay.year}년 제{essay.examRound}회 {essay.subject} 문제 {essay.examNumber} · 공식 모범답안·채점기준은 공개되지 않아 채점기준은 직접 작성한 예시 기준입니다. 자필 답안 업로드 후 원문 위 첨삭 흐름을 기본으로 쓰세요.</p>
      ) : essay?.source === "sample" ? (
        <p className="muted"><span className="badge">연습용</span> 직접 작성한 논술 연습 문항입니다.</p>
      ) : null}

      {showForm && (
        <div className="card">
          <h3>논술 문항 등록</h3>
          <label htmlFor="essay-form-subject">과목</label>
          <select
            id="essay-form-subject"
            value={form.subject}
            onChange={(e) => setForm({ ...form, subject: e.target.value as Subject2 })}
          >
            {SUBJECTS_2.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <label htmlFor="essay-form-title">제목</label>
          <input id="essay-form-title" maxLength={500} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <label htmlFor="essay-form-prompt">문제 지문</label>
          <textarea id="essay-form-prompt" rows={3} maxLength={20000} value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} />
          <label htmlFor="essay-form-model">모범답안·학원 채점안 (선택, 보정 자료)</label>
          <textarea id="essay-form-model" rows={4} maxLength={50000} value={form.modelAnswer} placeholder="있으면 채점 결과에서 내 답안과 나란히 비교할 수 있습니다." onChange={(e) => setForm({ ...form, modelAnswer: e.target.value })} />
          <h3>채점기준표 항목</h3>
          {rubricDrafts.map((r, i) => (
            <div key={i} className="card">
              <label htmlFor={`rubric-name-${i}`}>항목명</label>
              <input
                id={`rubric-name-${i}`}
                maxLength={100}
                value={r.name}
                onChange={(e) => {
                  const next = [...rubricDrafts];
                  next[i] = { ...r, name: e.target.value };
                  setRubricDrafts(next);
                }}
              />
              <div className="row">
                <div style={{ flex: 1 }}>
                  <label htmlFor={`rubric-score-${i}`}>배점</label>
                  <input
                    id={`rubric-score-${i}`}
                    type="number"
                    value={r.maxScore}
                    onChange={(e) => {
                      const next = [...rubricDrafts];
                      next[i] = { ...r, maxScore: Number(e.target.value) };
                      setRubricDrafts(next);
                    }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <label htmlFor={`rubric-axis-${i}`}>축 구분</label>
                  <select
                    id={`rubric-axis-${i}`}
                    value={r.axis}
                    onChange={(e) => {
                      const next = [...rubricDrafts];
                      next[i] = { ...r, axis: e.target.value as Axis };
                      setRubricDrafts(next);
                    }}
                  >
                    <option value="law">법령 근거</option>
                    <option value="ai">AI 판단</option>
                  </select>
                </div>
              </div>
              <label htmlFor={`rubric-keywords-${i}`}>필수 키워드 (쉼표 구분)</label>
              <input
                id={`rubric-keywords-${i}`}
                maxLength={5049}
                value={r.keywords}
                onChange={(e) => {
                  const next = [...rubricDrafts];
                  next[i] = { ...r, keywords: e.target.value };
                  setRubricDrafts(next);
                }}
              />
              <label htmlFor={`rubric-basis-${i}`}>근거 법령·조문 (법령 근거 항목)</label>
              <input
                id={`rubric-basis-${i}`}
                maxLength={500}
                value={r.legalBasis}
                onChange={(e) => {
                  const next = [...rubricDrafts];
                  next[i] = { ...r, legalBasis: e.target.value };
                  setRubricDrafts(next);
                }}
              />
            </div>
          ))}
          <div className="row">
            <button
              className="ghost"
              onClick={() =>
                setRubricDrafts([
                  ...rubricDrafts,
                  { name: "", maxScore: 5, axis: "ai", keywords: "", legalBasis: "" },
                ])
              }
            >
              항목 추가
            </button>
            <button className="primary" onClick={addEssay}>문항 등록</button>
          </div>
        </div>
      )}

      {essay && (
        <>
          <div className="card">
            <div className="row">
              <span className="badge">{essay.subject}</span>
              {essay.source === "sample" && <span className="badge">샘플 문항</span>}
            </div>
            <p style={{ fontSize: 16 }}>{essay.prompt}</p>
            <div className="row">
              <button className="ghost" onClick={() => {
                if (modelDraft !== null) { setModelDraft(null); return; }
                const stored = parseModelDraft(loadFormDraft("model"));
                if (stored && stored.editingId === essay.id) {
                  restoreModelDraftFor(essay.id);
                } else {
                  setModelBase(essay.modelAnswer ?? "");
                  setModelDraft(essay.modelAnswer ?? "");
                  setModelBaseWarning(false);
                  modelBaseSavedAtRef.current = "";
                }
              }}>
                {essay.modelAnswer ? "모범답안·채점안 수정" : "모범답안·채점안 등록 (선택)"}
              </button>
              <button className="danger" onClick={() => {
                if (!window.confirm("이 논술 문항을 삭제할까요? 답안 기록은 남지만, 작성 중이던 답안·자필 초안과 이 기기에 보관된 자필 원본 파일은 함께 지워집니다.")) return;
                const deletedId = essay.id;
                const nextId = state.essays.find((e) => e.id !== deletedId)?.id ?? "";
                // 배치 80(P2): 패널 언마운트·늦은 Blob 저장이 지운 초안과
                // 원본을 되살리지 않게 먼저 삭제 표시를 남긴다.
                markEssayDraftDiscarded(deletedId);
                // 배치 79: 팩 논술은 툼스톤을 남겨 재적용 때 되살아나지 않게 한다.
                update((s) => ({
                  ...s,
                  essays: s.essays.filter((e) => e.id !== deletedId),
                  packTombstones: addPackTombstone(s.packTombstones, deletedId),
                }));
                // 배치 74: 삭제한 문항의 모범답안 초안은 지운다.
                const storedModel = parseModelDraft(loadFormDraft("model"));
                if (storedModel && storedModel.editingId === deletedId) clearFormDraft("model");
                // 배치 80(P2): 컴퓨터 작성·자필 초안과 자필 원본 Blob도
                // 함께 지워 고아로 남지 않게 한다. 채점된 답안 기록은 남는다.
                try {
                  localStorage.setItem(
                    DRAFT_KEY,
                    JSON.stringify(removeEssayDraft(
                      parseEssayDraftMap(localStorage.getItem(DRAFT_KEY)), deletedId,
                    )),
                  );
                  localStorage.setItem(
                    HANDWRITTEN_DRAFT_KEY,
                    JSON.stringify(removeHandwrittenDraft(
                      parseHandwrittenDraftMap(localStorage.getItem(HANDWRITTEN_DRAFT_KEY)),
                      deletedId,
                    )),
                  );
                } catch { /* 초안 정리 실패가 문항 삭제를 막지는 않는다 */ }
                void deleteHandwrittenFiles(deletedId);
                delete pendingAnswerRef.current[deletedId];
                delete pendingModelRef.current[deletedId];
                setModelDraft(null);
                if (nextId) {
                  try { localStorage.setItem(LAST_ESSAY_KEY, nextId); } catch { /* 무시 */ }
                  applyEssaySwitch(nextId, { skipPersistModel: true });
                  // 전환 과정에서 충돌 초안이 삭제 문항 몫으로 다시
                  // 보관됐을 수 있어 전환 뒤에 한 번 더 비운다.
                  delete pendingAnswerRef.current[deletedId];
                  delete pendingModelRef.current[deletedId];
                } else { setEssayId(""); setAnswerText(""); setMemoEditing(null); setViewAnswerId(null); }
              }}>문항 삭제</button>
            </div>
            {modelDraft !== null && (
              <div>
                <label htmlFor="essay-model-draft">모범답안·학원 채점안 (개인 학습용으로 본인이 입력한 자료만)</label>
                {modelBaseWarning && (
                  <div className="banner" role="alert">
                    경고: 이 초안을 시작한 뒤 저장된 모범답안이 바뀌었습니다.
                    초안의 기준본과 현재 저장본이 다르니, 저장하면 현재 저장본을
                    초안 내용으로 덮습니다.
                  </div>
                )}
                {modelConflict && (
                  <div className="banner" role="alert">
                    다른 탭에서 모범답안 초안이 더 최근에 저장됐습니다. 지금
                    입력은 아직 초안에 덮어쓰지 않았습니다.{" "}
                    <button type="button" className="primary" onClick={() => {
                      const stored = parseModelDraft(modelConflict);
                      if (stored && stored.editingId === essay.id) {
                        setModelDraft(stored.text);
                        setModelBase(stored.base);
                        setModelBaseWarning(stored.base !== (essay.modelAnswer ?? ""));
                        modelBaseSavedAtRef.current = stored.savedAt;
                      } else if (stored) {
                        switchEssay(stored.editingId);
                      }
                      delete pendingModelRef.current[essay.id];
                      setModelConflict(null);
                    }}>다른 탭 초안 불러오기</button>{" "}
                    <button type="button" className="ghost" onClick={() => {
                      persistModelDraft(modelDraft, modelBase, essay.id, true);
                      delete pendingModelRef.current[essay.id];
                    }}>지금 입력으로 덮기</button>
                  </div>
                )}
                <textarea id="essay-model-draft" rows={6} maxLength={50000} value={modelDraft} onChange={(e) => {
                  setModelDraft(e.target.value);
                  // 배치 74: 입력마다 동기 저장해 탭 이동·새로고침에도 잇는다.
                  persistModelDraft(e.target.value, modelBase, essay.id);
                }} />
                <p className="muted">편집 초안은 이 기기에 자동 보관됩니다. 저장하거나 버리면 초안은 지워집니다.</p>
                <div className="row">
                  <button className="primary" onClick={() => {
                    if (modelConflict) {
                      setNote("다른 탭 초안과 충돌 중입니다. 위 배너에서 불러오기나 덮기를 먼저 선택하세요.");
                      return;
                    }
                    update((s) => ({ ...s, essays: s.essays.map((e) => e.id === essay.id ? { ...e, modelAnswer: modelDraft.trim() || undefined } : e) }));
                    const storedModel = parseModelDraft(loadFormDraft("model"));
                    if (storedModel && storedModel.editingId === essay.id) clearFormDraft("model");
                    modelBaseSavedAtRef.current = "";
                    setModelDraft(null);
                    setModelBaseWarning(false);
                    setNote("모범답안을 저장했습니다. 채점 결과에서 나란히 비교할 수 있습니다.");
                  }}>모범답안 저장</button>
                  <button className="ghost" onClick={() => {
                    if (!modelConflict) {
                      const storedModel = parseModelDraft(loadFormDraft("model"));
                      if (storedModel && storedModel.editingId === essay.id) clearFormDraft("model");
                      modelBaseSavedAtRef.current = "";
                    }
                    setModelDraft(null);
                    setModelBaseWarning(false);
                    setModelConflict(null);
                  }}>초안 버리기</button>
                </div>
              </div>
            )}
            <details>
              <summary>채점기준표 보기 (법령 근거·AI 판단 구분, 총 {essay.rubric.reduce((sum, r) => sum + r.maxScore, 0)}점)</summary>
            <table>
              <thead>
                <tr><th>항목</th><th>배점</th><th>축</th><th>키워드</th></tr>
              </thead>
              <tbody>
                {essay.rubric.map((r) => (
                  <tr key={r.id}>
                    <td>{r.name}{r.legalBasis ? <div className="muted">{r.legalBasis}</div> : null}</td>
                    <td>{r.maxScore}</td>
                    <td><span className={r.axis === "law" ? "badge law" : "badge"}>{AXIS_LABEL[r.axis]}</span></td>
                    <td className="muted">{r.keywords.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </details>
          </div>

          <div className="card">
            <h3>답안 작성 방식 · 답안 훈련 타이머</h3>
            <div className="row" role="group" aria-label="답안 작성 방식">
              <button
                className={inputMode === "handwritten" ? "primary" : "ghost"}
                aria-pressed={inputMode === "handwritten"}
                onClick={() => setInputMode("handwritten")}
              >
                자필 답안 업로드 (기본)
              </button>
              <button
                className={inputMode === "typed" ? "primary" : "ghost"}
                aria-pressed={inputMode === "typed"}
                onClick={() => setInputMode("typed")}
              >
                컴퓨터 작성
              </button>
            </div>
            <p className="muted">
              실전처럼 답안지에 자필로 쓴 뒤 PDF·이미지로 올려 확인하는 쪽이
              기본입니다. 타이머는 두 방식 모두 쓸 수 있습니다(자필은 제한 시간
              안에 쓰고 나서 업로드).
            </p>
            <div className="row">
              <select
                style={{ maxWidth: 180, flex: "1 1 150px" }}
                value={limitMinutes}
                onChange={(e) => setLimitMinutes(Number(e.target.value))}
                aria-label="답안 훈련 제한 시간"
              >
                {ESSAY_TIME_PRESETS.map((p) => (
                  <option key={p.minutes} value={p.minutes}>
                    {p.label}
                  </option>
                ))}
              </select>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={autoSubmit}
                  onChange={(e) => setAutoSubmit(e.target.checked)}
                />{" "}
                <span>시간 종료 시 자동 제출·채점<br /><span className="muted">컴퓨터 작성만 적용</span></span>
              </label>
            </div>
            <TimerBar
              state={timer.state}
              running={timer.running}
              onStart={timer.start}
              onPause={timer.pause}
              onReset={timer.reset}
            />
          </div>

          {inputMode === "handwritten" ? (
            <HandwrittenPanel
              key={essay.id}
              essayId={essay.id}
              grading={grading}
              editing={memoEditing}
              onGrade={(payload) => void grade(payload)}
              onSaveMemos={savePageMemos}
              onCancelEditing={() => setMemoEditing(null)}
            />
          ) : (
            <div className="card">
              <h3>컴퓨터 작성</h3>
              <p className="muted">
              문단은 빈 줄로 구분하세요. 첨삭은 문단 단위로 붙습니다.
              {draftSavedAt && ` 임시저장됨 ${draftSavedLabel(draftSavedAt)} (문항별로 보관돼 탭·문항을 옮겨도 유지됩니다).`}
              {draftError && <span className="badge danger" role="alert">{draftError}</span>}
              {latest && !latest.grade ? " 아래에 샘플 답안이 있으니 복사해 채점해 보세요." : ""}
            </p>
            <div className="row" style={{ marginBottom: 8 }}>
              <button type="button" className="ghost" onClick={() => {
                const scaffold = outlineScaffold(essay.title, essay.rubric);
                if (answerText.trim() && !window.confirm("입력란 앞에 목차 틀을 붙일까요? 기존 답안은 아래에 남습니다.")) return;
                applyAnswerText(answerText.trim() ? `${scaffold}\n\n${answerText}` : scaffold);
              }}>채점기준 목차 틀 넣기</button>
              <span className="muted">쟁점 누락을 막는 뼈대입니다. 자필로 쓸 때도 먼저 목차부터 잡으세요.</span>
            </div>
            <textarea
              rows={12}
              maxLength={100000}
              aria-label="논술 답안"
              value={answerText}
              onChange={(e) => applyAnswerText(e.target.value)}
              placeholder="Ⅰ. 서론&#10;..."
            />
            {(() => {
              const volume = answerVolume(
                answerText,
                essay.rubric.reduce((sum, r) => sum + r.maxScore, 0),
                timer.elapsed,
              );
              return (
                <p className="muted">
                  공백 제외 {volume.charsNoSpace}자 · 공백 포함 {volume.charsWithSpace}자 ·
                  문단 {volume.paragraphs}개 · 권장 분량 약 {volume.targetChars}자 (
                  {Math.round(volume.targetRatio * 100)}%)
                  {volume.charsPerMinute !== null &&
                    ` · 분당 약 ${volume.charsPerMinute}자`}
                </p>
              );
            })()}
            <div className="row">
              <label>
                채점 프롬프트 실험
                <select value={promptVariant} onChange={(e) => setPromptVariant(e.target.value as PromptVariantId)}>
                  {PROMPT_VARIANTS.map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </label>
              <span className="muted">
                {PROMPT_VARIANTS.find((v) => v.id === promptVariant)?.description} 같은 답안을 다른 변형으로 재채점하면 편차를 비교할 수 있습니다.
              </span>
            </div>
            <button className="primary" onClick={() => void grade()} disabled={grading || !answerText.trim()}>
              {grading
                ? "채점 중..."
                : timer.elapsed > 0
                  ? "제출하고 첨삭 채점 받기"
                  : "채점하기"}
            </button>
            {latest && !latest.grade && (
              <details>
                <summary>샘플 답안 보기</summary>
                <div className="paragraph">{latest.text}</div>
                <button className="ghost" onClick={() => applyAnswerText(latest.text)}>
                  샘플 답안을 입력란에 넣기
                </button>
              </details>
            )}
            </div>
          )}
          {note && <div className="banner" role="status">{note}</div>}

          {(() => {
            const gradedAnswers = myAnswers.filter((a) => a.grade);
            const viewing =
              gradedAnswers.find((a) => a.id === viewAnswerId) ??
              gradedAnswers[gradedAnswers.length - 1];
            if (!viewing?.grade) return null;
            const viewIdx = myAnswers.findIndex((a) => a.id === viewing.id);
            const prev = viewIdx > 0 ? myAnswers[viewIdx - 1] : undefined;
            return (
              <>
                {gradedAnswers.length > 1 && (
                  <div className="row" role="group" aria-label="답안 기록 선택">
                    <span className="muted">답안 기록 {myAnswers.length}건 · 점수 추이(조정 반영): {gradedAnswers.map((a) => finalGradeTotal(a.grade!)).join(" → ")}</span>
                    {gradedAnswers.map((a, i) => (
                      <button
                        key={a.id}
                        className={a.id === viewing.id ? "primary" : "ghost"}
                        aria-pressed={a.id === viewing.id}
                        onClick={() => setViewAnswerId(a.id)}
                      >
                        {i + 1}회차 {finalGradeTotal(a.grade!)}점
                      </button>
                    ))}
                  </div>
                )}
                {(viewing.inputMode === "handwritten" || viewing.file) && (
                  <div className="card">
                    <h3>
                      자필 답안 기록{" "}
                      {viewing.file && (
                        <span className="badge">
                          {viewing.file.kind === "pdf" ? "PDF" : "이미지"}
                        </span>
                      )}
                    </h3>
                    {viewing.file && (
                      <p className="muted">
                        {viewing.file.name} · {formatBytes(viewing.file.sizeBytes)}
                        {viewing.file.pageCount ? ` · ${viewing.file.pageCount}쪽` : ""}
                        {" "}· 채점 텍스트:{" "}
                        {viewing.file.textSource === "pdf-text"
                          ? "PDF 텍스트 레이어 추출"
                          : "수동 입력"}
                        <br />
                        파일 본문은 저장되지 않아 백업(JSON)에도 포함되지 않습니다.
                        원본을 다시 올리면 아래 첨삭 메모 위치를 페이지 위에서
                        확인할 수 있습니다.
                      </p>
                    )}
                    {viewing.pageMemos && viewing.pageMemos.length > 0 ? (
                      <ol className="hw-memo-list">
                        {sortPageMemos(viewing.pageMemos).map((m, i) => (
                          <li key={m.id}>
                            <span className="hw-memo-item">
                              <span className="badge">{i + 1}</span>{" "}
                              <span className="badge">{m.page}쪽</span>{" "}
                              <strong>{ANNOTATION_LABEL[m.kind] ?? m.kind}</strong>{" "}
                              <span className="muted">(x {m.x}%, y {m.y}%)</span>
                              <div>{m.text}</div>
                            </span>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="muted">페이지 첨삭 메모가 없습니다.</p>
                    )}
                    <p className="muted">
                      {viewing.pageStrokes && viewing.pageStrokes.length > 0
                        ? `펜 첨삭 획 ${viewing.pageStrokes.length}개가 기록에 저장돼 있습니다. 같은 파일을 다시 올리면 원문 위에 표시됩니다.`
                        : "펜 첨삭 획이 없습니다. 첨삭 편집에서 펜 모드로 원문 위에 직접 그을 수 있습니다."}
                    </p>
                    <button
                      className="ghost"
                      onClick={() => {
                        setInputMode("handwritten");
                        setMemoEditing({
                          recordId: viewing.id,
                          memos: viewing.pageMemos ?? [],
                          strokes: viewing.pageStrokes ?? [],
                          fileName: viewing.file?.name,
                          source: "loaded",
                        });
                      }}
                    >
                      첨삭 메모·펜 획 이어서 편집
                    </button>
                  </div>
                )}
                {(() => {
                  const sameText = gradedAnswers.filter((a) => a.text === viewing.text && a.id !== viewing.id && a.grade);
                  const other = sameText[sameText.length - 1];
                  if (!other?.grade || !viewing.grade) return null;
                  const v = gradeVariance(viewing.grade, other.grade);
                  return (
                    <div className="banner" role="status">
                      같은 답안 재채점 편차: 총점 차이 {v.totalDiff}점
                      {v.maxItemDiff > 0 && ` · 가장 큰 항목 편차 「${v.itemName}」 ${v.maxItemDiff}점 (주관성이 큰 항목)`}
                    </div>
                  );
                })()}
                <div className="row">
                  <button className="ghost" disabled={grading} onClick={() => {
                    setInputMode("typed");
                    applyAnswerText(viewing.text);
                    setNote("같은 답안을 입력란에 넣었습니다. 다시 채점하면 재채점 편차가 표시됩니다.");
                  }}>같은 답안 재채점하기</button>
                </div>
                <GradeView
                  text={viewing.text}
                  grade={viewing.grade}
                  prevText={prev?.grade ? prev.text : undefined}
                  actions={{
                    modelAnswer: essay.modelAnswer,
                    onAdjust: (rubricId, score, reason) => update((s) => ({
                      ...s,
                      answers: s.answers.map((a) => a.id === viewing.id && a.grade ? {
                        ...a,
                        grade: { ...a.grade, items: a.grade.items.map((i) => i.rubricId === rubricId ? { ...i, adjustedScore: score, adjustReason: score === undefined ? undefined : reason || undefined } : i) },
                      } : a),
                    })),
                    onVerdict: (annotationIndex, verdict, reason) => update((s) => ({
                      ...s,
                      answers: s.answers.map((a) => a.id === viewing.id && a.grade ? {
                        ...a,
                        grade: { ...a.grade, annotations: a.grade.annotations.map((ann, i) => i === annotationIndex ? { ...ann, verdict, verdictReason: verdict ? reason || undefined : undefined } : ann) },
                      } : a),
                    })),
                    onMissingCards: () => {
                      if (!viewing.grade) return;
                      const drafts = missingToCards(viewing.grade).filter((d) => !state.cards.some((c) => c.front === d.front));
                      if (drafts.length === 0) { setNote("이미 카드로 만든 빠진 쟁점입니다."); return; }
                      update((s) => ({ ...s, cards: [...s.cards, ...drafts.map((d) => ({ id: uid(), ...d, intervalDays: 1, dueDate: todayKey(), reviews: 0, createdAt: new Date().toISOString() }))] }));
                      setNote(`빠진 쟁점 ${drafts.length}건을 암기 카드로 만들었습니다.`);
                    },
                  }}
                />
              </>
            );
          })()}
        </>
      )}
      <EssayMock state={state} update={update} />
    </section>
  );
}
