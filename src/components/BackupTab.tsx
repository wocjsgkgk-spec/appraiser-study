"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cardsToTsv, exportState, parseImportedState } from "@/lib/store";
import { answersToCsv, cardsToCsv, parseCardsCsv, parseQuestionsCsv, questionsToCsv, studyLogsToCsv, wrongNotesToCsv } from "@/lib/csv";
import { todayKey } from "@/lib/cards";
import { summarizeUsage } from "@/lib/usage";
import { syncStateSummary } from "@/lib/sync";
import { mergeSyncDownload, toSyncState } from "@/lib/batch63";
import { planReplace } from "@/lib/batch65";
import { formatImportReport, parseImportedStateWithReport } from "@/lib/batch66";
import {
  appendSnapshotSlotAtomic,
  clearAllHandwrittenFiles,
  clearSyncBaseSnapshot,
  listHandwrittenEntries,
  loadSyncBaseSnapshot,
  migrateLegacySnapshotAtomic,
  saveSnapshotToIdb,
  saveSnapshotToIdbIfAbsent,
  saveSyncBaseSnapshot,
} from "@/lib/idbStore";
import { canUseSyncBaseSnapshot } from "@/lib/batch72";
import { buildJarvisSummary, summaryToJson, summaryToMarkdown } from "@/lib/summary";
// fflate 0.8.4 · ical-generator 11.1.5 (MIT, 버전 고정) — ZIP 묶음·캘린더 내보내기
import { buildExamCalendar, buildZipBundle } from "@/lib/bundle";
import type { ConnectionStatus } from "@/lib/status";
import { uid } from "./shared";
// qrcode.react 4.2.0 (ISC, https://github.com/zpao/qrcode.react) 버전 고정
import { QRCodeSVG } from "qrcode.react";
import { appQrValue } from "@/lib/batch25";
import { buildBackupEnvelope, DRAFT_BACKUP_KEYS, unwrapBackup } from "@/lib/batch71";
import { formatBytes as formatStorageBytes, HANDWRITTEN_BUDGET_BYTES } from "@/lib/batch73";
import {
  orderSnapshotCandidates, pickParseableSnapshot,
  type SnapshotCandidate, type SnapshotSaveResult,
} from "@/lib/batch74";
import type { AppState } from "@/lib/types";
import type { Updater } from "./shared";
import { fetchJsonWithTimeout, fetchWithTimeout, FETCH_TIMEOUTS } from "@/lib/batch77";
import {
  backupSizeWarning,
  dedupeWithinFile,
  omittedDraftKeys,
  orphanHandwrittenIds,
} from "@/lib/batch81";

const SNAPSHOT_KEY = "appraiser-study-pre-import-snapshot-v1";
const SYNC_BASE_KEY = "appraiser-study-sync-base-updated-at-v1";

/** 연결 항목별 발급·등록 안내 (값은 화면에 표시하지 않는다) */
const CONNECTION_GUIDE: Record<string, string> = {
  APP_PASSWORD: "직접 정한 비밀번호를 Vercel 환경변수(로컬은 .env.local)에 APP_PASSWORD로 등록. 배포 시 필수.",
  LOCAL_AI_BASE_URL: "서버 경유 로컬 AI 주소(선택). Vercel 서버는 내 PC localhost에 닿지 못하므로 터널·자체 호스팅 주소일 때만 동작. 같은 PC에서는 튜터 탭의 무료 로컬 LLM 패널(브라우저 직접 연결)을 쓰세요.",
  LOCAL_AI_MODEL: "서버 경유 로컬 AI 모델명. 주소와 함께 있어야 서버 AI 1순위로 쓴다.",
  LOCAL_AI_API_KEY: "선택. 로컬 AI가 키를 요구할 때만 등록.",
  GEMINI_API_KEY: "Google AI Studio에서 발급해 GEMINI_API_KEY로 등록. 무료 한도 범위에서 먼저 쓰인다.",
  ANTHROPIC_API_KEY: "Anthropic Console에서 발급해 ANTHROPIC_API_KEY로 등록.",
  OPENAI_API_KEY: "OpenAI 플랫폼에서 발급해 OPENAI_API_KEY로 등록.",
  GEMINI_MODEL: "선택. 비우면 기본 모델을 쓴다.",
  ANTHROPIC_MODEL: "선택. 비우면 기본 모델을 쓴다.",
  OPENAI_MODEL: "선택. 비우면 기본 모델을 쓴다.",
  LAW_API_OC: "open.law.go.kr에서 Open API 이용 신청 후 인증값(OC)을 LAW_API_OC로 등록.",
  SUPABASE_URL: "Supabase 프로젝트 Settings > API의 Project URL을 SUPABASE_URL로 등록.",
  SUPABASE_SERVICE_ROLE_KEY: "같은 화면의 service_role 키를 SUPABASE_SERVICE_ROLE_KEY로 등록. 서버 전용, 코드·브라우저에 넣지 말 것. 먼저 docs/supabase-schema.sql 실행 필요.",
};

export default function BackupTab({
  state,
  getState,
  update,
  limits,
}: {
  state: AppState;
  /** 배치 65: 렌더 시점보다 앞선 최신 상태(stateRef). 확인·내보내기 기준. */
  getState: () => AppState;
  update: Updater;
  limits: { dailyCallLimit: number; monthlyTokenLimit: number };
}) {
  const [message, setMessage] = useState("");
  // 배치 72·74: 교체 전 스냅샷 복원 후보(슬롯+IDB 단일+local 폴백)를
  // 캡처 시각 최신순으로 전부 노출한다.
  const [snapshotCandidates, setSnapshotCandidates] = useState<SnapshotCandidate[]>([]);
  // 배치 79: 스냅샷 슬롯 손상·읽기 오류 경고. 덮어쓰지 않고 알린다.
  const [snapshotWarning, setSnapshotWarning] = useState("");
  const [handwrittenEntries, setHandwrittenEntries] = useState<
    { essayId: string; bytes: number; savedAt: string; displayName: string }[]
  >([]);
  useEffect(() => {
    let cancelled = false;
    void listHandwrittenEntries().then((entries) => {
      if (!cancelled) setHandwrittenEntries(entries);
    });
    return () => { cancelled = true; };
  }, []);
  // 배치 64·72·74·79: 스냅샷 후보 수집. 옛 단일 보관본은 단일
  // 트랜잭션으로 슬롯에 이전하되 캡처 시각은 봉투 exportedAt을
  // 쓰고, 없으면 빈 시각(레거시)으로 둬 최신 후보로 오인하지
  // 않는다. 슬롯 원문이 손상이거나 읽기에 실패하면 덮어쓰지 않고
  // 경고 배너로 알리며, 읽을 수 있는 후보만 보여준다.
  const refreshSnapshotCandidates = useCallback(async (): Promise<SnapshotCandidate[]> => {
    const capturedAtOf = (raw: string): string => {
      try {
        const parsed = JSON.parse(raw) as { exportedAt?: unknown };
        return typeof parsed.exportedAt === "string" ? parsed.exportedAt : "";
      } catch { return ""; }
    };
    const migration = await migrateLegacySnapshotAtomic(capturedAtOf);
    let slots: { id: string; createdAt: string; label: string; json: string }[] = [];
    let idbRaw: string | null = null;
    if (migration.status === "error") {
      setSnapshotWarning(
        "교체 전 보관본(스냅샷)을 읽지 못했습니다. 기존 보관본은 덮어쓰지 않았습니다. 새로고침 후에도 계속되면 백업 JSON을 내보내 보관하세요.",
      );
    } else if (migration.status !== "unavailable") {
      slots = migration.slots;
      idbRaw = migration.singleRaw;
      if (migration.status === "corrupt") {
        setSnapshotWarning(
          "교체 전 보관본 슬롯이 손상돼 있어 덮어쓰지 않았습니다. 읽을 수 있는 보관본만 아래에 보여줍니다. 백업 JSON을 내보내 보관하세요.",
        );
      } else {
        setSnapshotWarning("");
      }
    }
    let localRaw: string | null = null;
    let localAt = "";
    try {
      localRaw = localStorage.getItem(SNAPSHOT_KEY);
      localAt = localStorage.getItem(SNAPSHOT_KEY + "-at") ?? "";
    } catch { /* 무시 */ }
    if (slots.length === 0 && !idbRaw && localRaw) {
      // local 폴백본을 IDB 단일 보관본으로 원자적으로 이전한다.
      // 다른 탭이 먼저 보관본을 만들었으면 그 본을 덮지 않고
      // local 본은 후보로 남긴다.
      const moved = await saveSnapshotToIdbIfAbsent(localRaw);
      if (moved.status === "written") {
        try {
          localStorage.removeItem(SNAPSHOT_KEY);
          localStorage.removeItem(SNAPSHOT_KEY + "-at");
        } catch { /* 무시 */ }
        idbRaw = localRaw;
        localRaw = null;
      } else if (moved.status === "present" && moved.singleRaw === localRaw) {
        // 다른 탭이 같은 본을 이미 이전했다. local 사본만 정리한다.
        try {
          localStorage.removeItem(SNAPSHOT_KEY);
          localStorage.removeItem(SNAPSHOT_KEY + "-at");
        } catch { /* 무시 */ }
        idbRaw = moved.singleRaw;
        localRaw = null;
      } else if (moved.status === "present" && moved.singleRaw) {
        idbRaw = moved.singleRaw;
      }
    }
    const candidates: SnapshotCandidate[] = [
      ...slots.map((slot) => ({
        id: slot.id, source: "slots" as const,
        capturedAt: slot.createdAt, label: slot.label, json: slot.json,
      })),
      ...(idbRaw ? [{
        id: "idb-single", source: "idb-single" as const,
        capturedAt: capturedAtOf(idbRaw), label: "교체 전 상태(IDB 단일 보관본)", json: idbRaw,
      }] : []),
      ...(localRaw ? [{
        id: "local", source: "local" as const,
        capturedAt: localAt || capturedAtOf(localRaw),
        label: "교체 전 상태(local 폴백)", json: localRaw,
      }] : []),
    ];
    const ordered = orderSnapshotCandidates(candidates);
    setSnapshotCandidates(ordered);
    return ordered;
  }, []);
  useEffect(() => {
    // 마운트 시 기기 저장소에서 복원 후보를 읽어 온다(외부 시스템 동기화).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshSnapshotCandidates();
  }, [refreshSnapshotCandidates]);
  const fileRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const [csvKind, setCsvKind] = useState<"questions" | "cards">("questions");
  const usage = summarizeUsage(state.usage, new Date(), limits);
  const [conn, setConn] = useState<ConnectionStatus | null>(null);
  const [connError, setConnError] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncBase, setSyncBase] = useState<string | null>(
    () => (typeof window !== "undefined" ? localStorage.getItem(SYNC_BASE_KEY) : null),
  );

  // 배치 71: 동기화 페이로드 크기 미리보기(상한 도달 전 경고).
  const syncBytes = useMemo(
    () => new Blob([exportState(toSyncState(state))]).size,
    [state],
  );
  const loadStatus = useCallback(async () => {
    try {
      const { res, data } = await fetchJsonWithTimeout<ConnectionStatus & { error?: string }>("/api/status", { cache: "no-store" }, FETCH_TIMEOUTS.clientApi);
      if (!res.ok) {
        setConn(null);
        setConnError(data?.error ?? "연결 상태를 불러오지 못했습니다.");
        return;
      }
      setConn(data);
      setConnError("");
    } catch {
      setConnError("연결 상태를 불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchJsonWithTimeout<ConnectionStatus & { error?: string }>("/api/status", { cache: "no-store" }, FETCH_TIMEOUTS.clientApi)
      .then(async ({ res, data }) => {
        if (cancelled) return;
        if (!res.ok || !data) setConnError(data?.error ?? "연결 상태를 불러오지 못했습니다.");
        else setConn(data);
      })
      .catch(() => {
        if (!cancelled) setConnError("연결 상태를 불러오지 못했습니다.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function rememberSyncBase(updatedAt: string | null) {
    setSyncBase(updatedAt);
    // 배치 72: 기준이 무효화되면 기준 스냅샷도 함께 버린다.
    if (!updatedAt) void clearSyncBaseSnapshot();
    try {
      if (updatedAt) localStorage.setItem(SYNC_BASE_KEY, updatedAt);
      else localStorage.removeItem(SYNC_BASE_KEY);
    } catch { /* 무시 */ }
  }

  async function syncUpload(force = false) {
    setSyncBusy(true);
    try {
      // 배치 72: 올린 페이로드 그대로를 기준 스냅샷으로 남긴다.
      const uploadedJson = exportState(toSyncState(getState()));
      const { res, data } = await fetchJsonWithTimeout<{
        ok?: boolean; updatedAt?: string; error?: string;
        conflict?: boolean; serverUpdatedAt?: string;
      }>("/api/sync", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // 배치 63: 기출 본문(팩으로 다시 받는 항목)은 빼고 사용자 기록만 올린다.
          // 배치 65: 렌더 시점이 아닌 클릭 시점 최신 상태로 올린다.
          state: JSON.parse(uploadedJson) as unknown,
          baseUpdatedAt: syncBase,
          force,
        }),
      }, FETCH_TIMEOUTS.sync);
      if (res.status === 409 && data?.conflict) {
        const when = data?.serverUpdatedAt
          ? new Date(data.serverUpdatedAt).toLocaleString("ko-KR")
          : "알 수 없음";
        if (
          window.confirm(
            `다른 기기가 먼저 업로드했습니다(서버 마지막 업로드: ${when}).\n지금 이 기기 데이터로 서버를 덮어쓸까요? 취소하면 먼저 다운로드해 확인하세요.`,
          )
        ) {
          await syncUpload(true);
        } else {
          setMessage(`업로드를 취소했습니다. 서버 마지막 업로드: ${when}`);
        }
        return;
      }
      if (!res.ok) {
        setMessage(data?.error ?? "업로드에 실패했습니다.");
        return;
      }
      rememberSyncBase(data?.updatedAt ?? null);
      if (data?.updatedAt) {
        void saveSyncBaseSnapshot({ updatedAt: data.updatedAt, json: uploadedJson });
      }
      update((s) => ({ ...s, lastSyncAt: new Date().toISOString() }));
      setMessage(
        `서버에 업로드했습니다${data?.updatedAt ? ` (${new Date(data.updatedAt).toLocaleString("ko-KR")})` : ""}. 다른 기기에서 다운로드하면 이어서 쓸 수 있습니다.`,
      );
    } catch {
      setMessage("업로드 중 오류가 발생했습니다.");
    } finally {
      setSyncBusy(false);
    }
  }

  async function syncDownload() {
    setSyncBusy(true);
    try {
      const { res, data } = await fetchJsonWithTimeout<{
        exists?: boolean; state?: unknown; updatedAt?: string | null; error?: string;
      }>("/api/sync", { cache: "no-store" }, FETCH_TIMEOUTS.sync);
      if (!res.ok) {
        setMessage(data?.error ?? "다운로드에 실패했습니다.");
        return;
      }
      if (!data?.exists || !data.state) {
        setMessage("서버에 업로드된 데이터가 없습니다. 먼저 한 기기에서 업로드하세요.");
        return;
      }
      // 배치 63: 서버 기록에 이 기기의 기출 본문을 채워 병합한다.
      // 배치 65: 확인 건수는 지금(클릭·확인 시점) 최신 상태 기준
      // 미리보기이고, 실제 적용은 함수형 업데이트 안에서 적용 시점
      // 최신 상태로 다시 병합한다. 기다리는 동안 생긴 기록이
      // 클릭 시점 병합본에 덮여 사라지지 않는다.
      const remote = parseImportedState(JSON.stringify(data.state));
      const base = getState();
      // 배치 72: 마지막으로 서버와 맞춘 기준 스냅샷이 있으면 진짜
      // 공통 조상으로 3방향 병합한다(삭제 전파 포함). 기준이 어긋나면
      // 기존 합집합 병합으로 돌아가 미업로드 기록을 지우지 않는다.
      const baseSnap = await loadSyncBaseSnapshot();
      const ancestor =
        baseSnap && canUseSyncBaseSnapshot(syncBase, baseSnap.updatedAt)
          ? parseImportedState(baseSnap.json)
          : null;
      // 배치 80(P2): 미리보기도 실제 적용과 같은 병합 모드로 계산한다.
      // 조상이 없을 때 적용은 base를 기준으로 삭제 전파 없이 합집합
      // 병합하는데, 미리보기만 2인자 호출이라 확인 건수가 적용 결과와
      // 어긋날 수 있었다.
      const preview = ancestor
        ? mergeSyncDownload(base, remote, ancestor)
        : mergeSyncDownload(base, remote, base, { propagateDeletions: false });
      const when = data.updatedAt
        ? new Date(data.updatedAt).toLocaleString("ko-KR")
        : "알 수 없음";
      if (
        !window.confirm(
          `서버 데이터(마지막 업로드: ${when})\n${syncStateSummary(preview)}\n위 건수는 확인 시점 기준입니다. 적용할 때는 그 사이 이 기기에서 생긴 풀이·답안·카드 진행 등 기록과 고친 항목·시험 일정 같은 설정 변경까지 병합해 반영합니다. 기존 데이터는 이 데이터로 교체되며, 교체 전 상태는 적용 시점 기준으로 따로 보관해 되돌릴 수 있습니다. 계속할까요?`,
        )
      ) {
        setMessage("다운로드를 취소했습니다.");
        return;
      }
      const { baseSnapshot, latestSnapshot, changedDuringWait } = await replaceWithSnapshot(
        base,
        // 배치 67: 확인 시점(base)과 대조해 대기 중 편집·설정 변경까지 살린다.
        (latest) => ({
          ...(ancestor
            ? mergeSyncDownload(latest, remote, ancestor)
            : mergeSyncDownload(latest, remote, base, { propagateDeletions: false })),
          lastSyncAt: new Date().toISOString(),
        }),
      );
      rememberSyncBase(data?.updatedAt ?? null);
      if (data?.updatedAt) {
        void saveSyncBaseSnapshot({
          updatedAt: data.updatedAt,
          json: exportState(toSyncState(remote)),
        });
      }
      const snapshotOk = baseSnapshot.ok || Boolean(latestSnapshot?.ok);
      // 배치 79: 슬롯 손상·읽기 오류 경고는 결과 안내에 함께 전한다.
      const snapshotWarningText = latestSnapshot?.warning ?? baseSnapshot.warning ?? "";
      setMessage(
        (snapshotOk
          ? "서버 데이터를 내려받아 적용했습니다. 교체 전 상태로 되돌릴 수도 있습니다."
          : "서버 데이터를 내려받아 적용했습니다. 다만 교체 전 상태를 보관하지 못해 되돌리기는 할 수 없습니다.") +
          (changedDuringWait && latestSnapshot?.ok
            ? " 확인하는 사이 생긴 기록까지 합집합으로 병합해 적용했고, 교체 전 보관본도 적용 시점 기준이라 대기 중 기록이 포함됐습니다."
            : changedDuringWait
              ? " 확인하는 사이 생긴 기록은 합집합으로 병합해 적용했지만, 적용 시점 보관본 저장이 실패해 그 기록은 보관본에 없을 수 있습니다."
              : "") +
          " 팩 지문은 이 기기의 최신값을 유지했으니, 법령 탭에서 '공개 자료 팩 가져오기·업데이트'를 한 번 눌러 최신 팩인지 확인하세요." +
          (snapshotWarningText ? ` ${snapshotWarningText}` : ""),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "다운로드에 실패했습니다.");
    } finally {
      setSyncBusy(false);
    }
  }

  function summaryText(kind: "md" | "json"): string {
    const summary = buildJarvisSummary(getState(), todayKey(), new Date().toISOString());
    return kind === "md" ? summaryToMarkdown(summary) : summaryToJson(summary);
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summaryText("md"));
      setMessage("자비스 요약(마크다운, 읽기 전용)을 복사했습니다.");
    } catch {
      setMessage("복사에 실패했습니다. 아래 미리보기에서 직접 복사하거나 파일로 내려받으세요.");
    }
  }

  function downloadSummary(kind: "md" | "json") {
    const blob = new Blob([summaryText(kind)], {
      type: kind === "md" ? "text/markdown;charset=utf-8" : "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `appraiser-study-summary-${todayKey()}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("자비스 요약(읽기 전용)을 내려받았습니다. 복원용 백업이 아닙니다.");
  }

  // 배치 71·73: 백업·스냅샷에 작성 중 초안(논술·자필·모의·계산·작성 폼)을 함께 담는다.
  function collectDrafts(): Record<string, string | null> {
    const drafts: Record<string, string | null> = {};
    for (const key of DRAFT_BACKUP_KEYS) {
      try { drafts[key] = localStorage.getItem(key); } catch { drafts[key] = null; }
    }
    return drafts;
  }
  function backupJson(): string {
    return buildBackupEnvelope(exportState(getState()), collectDrafts(), new Date().toISOString());
  }

  function download() {
    const json = backupJson();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `appraiser-study-backup-${todayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    update((s) => ({ ...s, lastBackupAt: new Date().toISOString() }));
    // 배치 81: 크기 초과로 빠진 초안과 가져오기 상한 근접을 알린다.
    const omitted = omittedDraftKeys(collectDrafts(), DRAFT_BACKUP_KEYS);
    setMessage(
      "백업 파일을 내려받았습니다. 작성 중 초안도 함께 담겼습니다. 안전한 곳에 보관하세요." +
        (omitted.length > 0
          ? ` 다만 초안 ${omitted.length}종은 너무 커서 백업에서 빠졌습니다.`
          : "") +
        backupSizeWarning(blob.size),
    );
  }

  /**
   * 교체 전 상태 보관(배치 64: IndexedDB 우선, 실패 시 localStorage 폴백).
   * 배치 65: 보관 대상은 호출자가 넘긴 적용 시점 최신 상태이고,
   * JSON 직렬화는 첫 await 전에 동기적으로 끝내 캡처를 고정한다.
   * 배치 74: 캡처 시각은 단일 값으로 슬롯·봉투·local -at이 공유한다.
   * 배치 79: 슬롯 읽기-병합-쓰기는 단일 readwrite 트랜잭션으로
   * 원자화해 두 탭이 번갈아 저장해도 슬롯이 유실되지 않는다.
   * 슬롯 원문이 손상이거나 읽기에 실패하면 빈 슬롯으로 오인해
   * 덮지 않고, 폴백 층에 저장한 뒤 warning으로 알린다.
   */
  async function saveSnapshotOf(
    source: AppState,
    label = "교체 전 상태",
  ): Promise<SnapshotSaveResult> {
    const capturedAt = new Date().toISOString();
    // 배치 73: 스냅샷에도 초안을 담아 가져오기로 덮인 초안을 되돌릴 수 있게 한다.
    const json = buildBackupEnvelope(exportState(source), collectDrafts(), capturedAt);
    const slot = { id: uid(), createdAt: capturedAt, label, json };
    const clearLocalFallback = () => {
      try {
        localStorage.removeItem(SNAPSHOT_KEY);
        localStorage.removeItem(SNAPSHOT_KEY + "-at");
      } catch { /* 무시 */ }
    };
    const appended = await appendSnapshotSlotAtomic(slot);
    if (appended.status === "ok") {
      clearLocalFallback();
      void refreshSnapshotCandidates();
      return { ok: true, tier: "slots", capturedAt };
    }
    const warning =
      appended.status === "corrupt"
        ? "교체 전 보관본 슬롯이 손상돼 있어 기존 슬롯은 덮어쓰지 않고 다른 층에 보관했습니다. 백업 JSON을 내보내 보관하세요."
        : appended.status === "error"
          ? "교체 전 보관본 슬롯을 읽지 못해 기존 슬롯은 덮어쓰지 않고 다른 층에 보관했습니다."
          : undefined;
    if (warning) setSnapshotWarning(warning);
    if (await saveSnapshotToIdb(json)) {
      clearLocalFallback();
      void refreshSnapshotCandidates();
      return { ok: true, tier: "idb-single", capturedAt, warning };
    }
    try {
      localStorage.setItem(SNAPSHOT_KEY, json);
      localStorage.setItem(SNAPSHOT_KEY + "-at", capturedAt);
      void refreshSnapshotCandidates();
      return { ok: true, tier: "local", capturedAt, warning };
    } catch {
      return { ok: false, tier: null, capturedAt, warning };
    }
  }

  /**
   * 교체 작업 공통 경로(배치 65·79).
   * 확인 시점(base) 본을 먼저 보관하고, 적용 시점 최신 상태(latest)
   * 본도 교체 적용 전에 보관 완료를 기다린다. 예전에는 update
   * 콜백 안에서 스냅샷 저장을 시작만 하고 교체본 저장이 먼저
   * 끝나, 그 사이 종료되면 적용 시점 보관본 없이 교체만 남았다.
   * 이제는 최신 상태를 잡아 스냅샷을 먼저 저장하고, 저장하는
   * 동안 상태가 바뀌었으면(참조 비교) 새 최신 상태로 다시
   * 보관한 뒤 적용한다. 재시도 상한을 넘기면 마지막으로 잡은
   * 상태 기준으로 적용하되 확인 시점 보관본은 이미 보장돼 있다.
   * 교체 결과는 immediate로 디바운스를 건너뛰어 바로 저장한다.
   * 배치 74: 확인 시점과 적용 시점 보관 결과를 분리해 돌려준다.
   * "대기 중 기록 포함" 안내는 latest 성공일 때만 한다.
   */
  async function replaceWithSnapshot(
    base: AppState,
    build: (latest: AppState) => AppState,
  ): Promise<{
    baseSnapshot: SnapshotSaveResult;
    latestSnapshot: SnapshotSaveResult | null;
    changedDuringWait: boolean;
  }> {
    const baseSnapshot = await saveSnapshotOf(base);
    let latestSnapshot: SnapshotSaveResult | null = null;
    let changedDuringWait = false;
    const MAX_ATTEMPTS = 3;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const latestBefore = getState();
      latestSnapshot = await saveSnapshotOf(latestBefore);
      let applied = false;
      let fallbackSnapshot: Promise<SnapshotSaveResult> | null = null;
      await update((latest) => {
        if (latest !== latestBefore && attempt + 1 < MAX_ATTEMPTS) {
          // 스냅샷 저장 중 상태가 바뀌었다. 적용하지 않고 다시 보관한다.
          return latest;
        }
        const plan = planReplace(base, latest, build);
        changedDuringWait = plan.changedDuringWait;
        applied = true;
        if (latest !== latestBefore) {
          // 재시도 상한 도달: 적용 시점 본을 마저 보관하고 기다린다.
          fallbackSnapshot = saveSnapshotOf(plan.snapshotSource);
        }
        return plan.next;
      }, { immediate: true });
      if (fallbackSnapshot) latestSnapshot = await fallbackSnapshot;
      if (applied) break;
    }
    return { baseSnapshot, latestSnapshot, changedDuringWait };
  }

  async function importFile(file: File) {
    try {
      if (file.size > 20 * 1024 * 1024) {
        setMessage("백업 파일이 20MB를 넘어 가져오지 않았습니다. 이 앱에서 내보낸 JSON인지 확인하세요.");
        return;
      }
      const text = await file.text();
      // 배치 71: 봉투 백업이면 초안도 함께 복원한다(구버전은 초안 없음).
      const { drafts: importedDrafts } = unwrapBackup(text);
      const draftCount = Object.keys(importedDrafts).length;
      // 배치 66: 정규화에서 버린 항목·자른 필드를 함께 보고한다.
      const report = parseImportedStateWithReport(text);
      const imported = report.state;
      const reportText = formatImportReport(report);
      const summary = `문제 ${imported.questions.length}개 · 답안 ${imported.answers.length}건 · 카드 ${imported.cards.length}장 · 조문 ${imported.statutes.length}개`;
      // 배치 65: 건수는 백업 파일 기준이고, 교체 전 보관본은 적용
      // 시점 최신 상태 기준이다. 파일을 읽고 확인하는 동안 생긴
      // 기록도 보관본에 들어가 되돌리기로 복구할 수 있다.
      const base = getState();
      if (
        !window.confirm(
          `가져올 백업: ${summary}${draftCount ? ` · 초안 ${draftCount}종` : ""}${reportText ? `\n정규화 보고: ${reportText}` : ""}\n기존 데이터는 이 백업으로 교체됩니다. 교체 전 상태는 적용 시점 최신 상태 기준으로 따로 보관해 되돌릴 수 있습니다. 계속할까요?`,
        )
      ) {
        setMessage("가져오기를 취소했습니다.");
        return;
      }
      const { baseSnapshot, latestSnapshot, changedDuringWait } = await replaceWithSnapshot(
        base,
        () => imported,
      );
      const snapshotOk = baseSnapshot.ok || Boolean(latestSnapshot?.ok);
      // 배치 79: 슬롯 손상·읽기 오류 경고는 결과 안내에 함께 전한다.
      const snapshotWarningText = latestSnapshot?.warning ?? baseSnapshot.warning ?? "";
      // 배치 70: 교체 뒤에는 옛 syncBase가 남아 충돌 경고 없이
      // 서버 최신본을 덮을 수 있어 무효화한다.
      rememberSyncBase(null);
      // 초안은 상태 교체가 끝난 뒤에 덮어쓴다. 봉투에 없는 초안 종류는
      // 이 기기 것을 지우지 않는다(구버전 백업으로 초안이 사라지지 않게).
      const failedDrafts: string[] = [];
      for (const [key, value] of Object.entries(importedDrafts)) {
        try { localStorage.setItem(key, value); } catch { failedDrafts.push(key); }
      }
      const orphanIds = orphanHandwrittenIds(
        await listHandwrittenEntries(),
        imported.essays.map((e) => e.id),
      );
      setMessage(
        (snapshotOk
          ? "백업을 가져왔습니다. 기존 데이터는 가져온 데이터로 교체됐고, 교체 전 상태로 되돌릴 수 있습니다."
          : "백업을 가져왔습니다. 다만 교체 전 상태를 보관하지 못해(브라우저 공간 부족 등) 되돌리기는 할 수 없습니다.") +
          (changedDuringWait && latestSnapshot?.ok
            ? " 확인하는 사이 생긴 기록은 교체 전 보관본에 들어 있어 되돌리기로 복구할 수 있습니다."
            : changedDuringWait
              ? " 확인하는 사이 생긴 기록은 적용 시점 보관본 저장이 실패해 보관본에 없을 수 있습니다."
              : "") +
          (failedDrafts.length > 0 ? ` 초안 ${failedDrafts.length}종은 브라우저 공간 부족으로 복원하지 못했습니다.` : "") +
          (orphanIds.length > 0
            ? ` 지금 상태에 없는 문항의 자필 원본 ${orphanIds.length}벌이 이 기기에 남아 있습니다. 아래 자필 원본 보관 목록에서 정리할 수 있습니다.`
            : "") +
          (reportText ? ` 정규화 보고: ${reportText}.` : "") +
          (snapshotWarningText ? ` ${snapshotWarningText}` : ""),
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "가져오기에 실패했습니다.");
    }
  }

  async function restoreSnapshot(chosen?: SnapshotCandidate) {
    // 배치 74: 후보를 새로 수집해 캡처 시각순으로 보고, 파싱이
    // 실패하면 다음 후보로 넘어간다.
    const candidates = await refreshSnapshotCandidates();
    const ordered = chosen
      ? [chosen, ...candidates.filter((c) => c.id !== chosen.id || c.source !== chosen.source)]
      : candidates;
    const picked = pickParseableSnapshot(ordered, (json) => parseImportedState(json));
    if (!picked) {
      setMessage("보관된 이전 상태를 읽지 못했습니다.");
      return;
    }
    const raw = picked.candidate.json;
    const snapshot = picked.value;
    // 배치 65: 확인 기준 상태를 잡아 두고, 실제 보관·교체는 적용
    // 시점 최신 상태 기준으로 한다(기다리는 동안 생긴 기록 보존).
    const base = getState();
    const when = picked.candidate.capturedAt
      ? ` (${new Date(picked.candidate.capturedAt).toLocaleString("ko-KR")} 보관본)`
      : " (보관 시각을 알 수 없는 이전 보관본)";
    if (!window.confirm(`가져오기 전 상태로 되돌릴까요?${when} 지금 데이터와 작성 중 초안은 교체되며, 적용 시점 최신 상태가 다시 보관돼 또 되돌릴 수 있습니다.`)) return;
    try {
      const unwrapped = unwrapBackup(raw);
      const { baseSnapshot, latestSnapshot, changedDuringWait } = await replaceWithSnapshot(
        base,
        () => snapshot,
      );
      const snapshotOk = baseSnapshot.ok || Boolean(latestSnapshot?.ok);
      // 배치 79: 슬롯 손상·읽기 오류 경고는 결과 안내에 함께 전한다.
      const snapshotWarningText = latestSnapshot?.warning ?? baseSnapshot.warning ?? "";
      rememberSyncBase(null);
      // 배치 73: 봉투 스냅샷이면 초안도 캡처 시점으로 되돌린다.
      // 봉투에 없는 키는 캡처 시점에 없던 초안이므로 지운다.
      const failedRestoreDrafts: string[] = [];
      if (unwrapped.isEnvelope) {
        for (const key of DRAFT_BACKUP_KEYS) {
          try {
            const value = unwrapped.drafts[key];
            if (value) localStorage.setItem(key, value);
            else localStorage.removeItem(key);
          } catch { failedRestoreDrafts.push(key); }
        }
      }
      // 배치 81: 새 상태에 없는 문항의 자필 원본이 남아 있으면 알린다.
      // 되돌리기로 문항이 돌아올 수 있어 지우지는 않는다.
      const orphanIds = orphanHandwrittenIds(
        await listHandwrittenEntries(),
        snapshot.essays.map((e) => e.id),
      );
      setMessage(
        (snapshotOk
          ? "가져오기 전 상태로 되돌렸습니다. 다시 누르면 방금 상태로 돌아갑니다."
          : "가져오기 전 상태로 되돌렸습니다. 방금 상태는 보관하지 못해 다시 돌아갈 수 없습니다.") +
          (changedDuringWait && latestSnapshot?.ok
            ? " 확인하는 사이 생긴 기록까지 포함해 방금 상태를 보관했습니다."
            : changedDuringWait
              ? " 확인하는 사이 생긴 기록은 적용 시점 보관본 저장이 실패해 보관본에 없을 수 있습니다."
              : "") +
          (failedRestoreDrafts.length > 0
            ? ` 초안 ${failedRestoreDrafts.length}종은 브라우저 공간 부족으로 되돌리지 못했습니다.`
            : "") +
          (orphanIds.length > 0
            ? ` 지금 상태에 없는 문항의 자필 원본 ${orphanIds.length}벌이 이 기기에 남아 있습니다. 아래 자필 원본 보관 목록에서 정리할 수 있습니다.`
            : "") +
          (snapshotWarningText ? ` ${snapshotWarningText}` : ""),
      );
    } catch {
      setMessage("보관된 이전 상태를 읽지 못했습니다.");
    }
  }

  function downloadTsv() {
    const blob = new Blob([cardsToTsv(state.cards)], { type: "text/tab-separated-values" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `appraiser-study-cards-${todayKey()}.tsv`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("암기 카드를 TSV로 내려받았습니다. Anki 등에서 앞면/뒷면/종류 열로 가져올 수 있습니다.");
  }

  function downloadCsv(kind: "questions" | "cards" | "wrong" | "answers" | "study") {
    const csv =
      kind === "questions" ? questionsToCsv(state.questions)
      : kind === "cards" ? cardsToCsv(state.cards)
      : kind === "wrong" ? wrongNotesToCsv(state.questions, state.wrongNotes)
      : kind === "answers" ? answersToCsv(state.answers, (id) => state.essays.find((e) => e.id === id)?.title ?? "(삭제된 문항)")
      : studyLogsToCsv(state.studyLogs ?? []);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `appraiser-study-${kind}-${todayKey()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage("CSV 파일을 내려받았습니다.");
  }

  function saveBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** 복원용 JSON + 각종 CSV + 요약을 ZIP 하나로 묶어 내려받는다. */
  function downloadZip() {
    const day = todayKey();
    const zip = buildZipBundle([
      { name: `backup-${day}.json`, text: backupJson() },
      { name: `questions-${day}.csv`, text: questionsToCsv(state.questions) },
      { name: `cards-${day}.csv`, text: cardsToCsv(state.cards) },
      { name: `cards-${day}.tsv`, text: cardsToTsv(state.cards) },
      { name: `wrong-notes-${day}.csv`, text: wrongNotesToCsv(state.questions, state.wrongNotes) },
      {
        name: `answers-${day}.csv`,
        text: answersToCsv(state.answers, (id) => state.essays.find((e) => e.id === id)?.title ?? "(삭제된 문항)"),
      },
      { name: `study-logs-${day}.csv`, text: studyLogsToCsv(state.studyLogs ?? []) },
      { name: `summary-${day}.md`, text: summaryText("md") },
      {
        name: "README.txt",
        text: "복원은 backup-*.json을 앱의 JSON 가져오기로 하세요. CSV·요약은 열람용입니다.\n작성 중 초안은 backup JSON에 함께 담깁니다. 자필 답안 파일 본문은 포함되지 않습니다.\n",
      },
    ]);
    saveBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `appraiser-study-backup-${day}.zip`);
    update((s) => ({ ...s, lastBackupAt: new Date().toISOString() }));
    setMessage("백업 ZIP을 내려받았습니다. 복원은 안의 backup JSON으로 하세요.");
  }

  /** 시험일을 휴대폰·PC 캘린더에 넣을 수 있는 .ics로 내려받는다. */
  function downloadCalendar() {
    const ics = buildExamCalendar({
      first: state.examDates?.first,
      second: state.examDates?.second,
      applyStart: state.examDates?.applyStart,
      applyEnd: state.examDates?.applyEnd,
      milestones: state.examDates?.milestones,
    });
    if (!ics) {
      setMessage("시험 일정이 설정되지 않았습니다. 오늘 학습 탭에서 접수·시험일을 먼저 정하세요.");
      return;
    }
    saveBlob(new Blob([ics], { type: "text/calendar;charset=utf-8" }), "appraiser-exam.ics");
    setMessage("시험 일정 .ics를 내려받았습니다. 캘린더 앱에서 열면 30·7·1일 전 알림과 함께 등록됩니다.");
  }

  async function importCsv(file: File) {
    try {
      if (file.size > 10 * 1024 * 1024) {
        setMessage("CSV 파일이 10MB를 넘어 가져오지 않았습니다.");
        return;
      }
      const text = await file.text();
      const now = new Date().toISOString();
      // 배치 65: 중복 판정은 파일을 읽는 동안 생긴 항목까지 반영해
      // 함수형 업데이트 안에서 적용 시점 최신 상태로 한다.
      if (csvKind === "questions") {
        const { items, skipped } = parseQuestionsCsv(text, uid, now);
        let added = 0;
        await update((s) => {
          const fresh = dedupeWithinFile(
            items,
            (q) => `${q.subject}|${q.stem}`,
            s.questions.map((q) => `${q.subject}|${q.stem}`),
          );
          added = fresh.length;
          return { ...s, questions: [...s.questions, ...fresh] };
        });
        setMessage(`CSV에서 문제 ${added}개를 추가했습니다. 중복 ${items.length - added}개, 형식 오류 ${skipped}행은 건너뛰었습니다.`);
      } else {
        const { items, skipped } = parseCardsCsv(text, uid, todayKey(), now);
        let added = 0;
        await update((s) => {
          const fresh = dedupeWithinFile(items, (c) => c.front, s.cards.map((c) => c.front));
          added = fresh.length;
          return { ...s, cards: [...s.cards, ...fresh] };
        });
        setMessage(`CSV에서 암기 카드 ${added}장을 추가했습니다. 중복 ${items.length - added}장, 형식 오류 ${skipped}행은 건너뛰었습니다.`);
      }
    } catch {
      setMessage("CSV 가져오기에 실패했습니다. 열 이름(subject, stem, choice1..5, answer, explanation / front, back, kind)을 확인하세요.");
    }
  }

  return (
    <section className="tab-section">
      <h2>백업·사용량</h2>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button
          type="button"
          className="ghost"
          onClick={() => {
            void fetchWithTimeout("/api/auth", { method: "DELETE" }, FETCH_TIMEOUTS.clientApi).then(() => window.location.reload());
          }}
        >
          이 기기에서 로그아웃
        </button>
      </div>

      <details className="today-group">
        <summary>
          <span>AI 채점 사용량</span>
          <span className="muted">오늘 {usage.todayCalls}회 · 이번 달 {usage.monthCalls}회(추정 한도 포함)</span>
        </summary>
      <div className="card">
        <h3>AI 채점 사용량</h3>
        <table>
          <tbody>
            <tr>
              <td>오늘 호출</td>
              <td>{usage.todayCalls}회 (무료 한도 추정 {usage.dailyCallLimit}회/일, 남은 추정 {usage.remainingTodayCalls}회)</td>
            </tr>
            <tr>
              <td>이번 달 호출</td>
              <td>{usage.monthCalls}회</td>
            </tr>
            <tr>
              <td>이번 달 토큰</td>
              <td>
                {usage.monthTokens.toLocaleString()} (무료 한도 추정{" "}
                {usage.monthlyTokenLimit.toLocaleString()}, 남은 추정{" "}
                {usage.remainingMonthTokens.toLocaleString()})
              </td>
            </tr>
          </tbody>
        </table>
        <p className="muted">
          한도는 제공자 정책에 따라 달라지는 추정값입니다. 환경변수
          AI_FREE_DAILY_CALL_LIMIT, AI_FREE_MONTHLY_TOKEN_LIMIT로 조정할 수 있습니다.
          규칙 기반 자가 채점은 토큰을 쓰지 않습니다. 서버에서도 같은 한도로
          호출을 막고 무료 대체로 답하지만(인스턴스 메모리 기준), 유료 키를
          연결할 때는 제공자 콘솔의 예산 상한·알림도 함께 설정하세요.
        </p>
        {state.usage.length > 0 && (
          <table>
            <thead>
              <tr><th>시각</th><th>제공자</th><th>입력 토큰</th><th>출력 토큰</th></tr>
            </thead>
            <tbody>
              {[...state.usage].reverse().slice(0, 10).map((u) => (
                <tr key={u.id}>
                  <td>{new Date(u.at).toLocaleString("ko-KR")}</td>
                  <td>{u.provider}</td>
                  <td>{u.tokensIn.toLocaleString()}</td>
                  <td>{u.tokensOut.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      </details>

      <div className="card">
        <h3>데이터 백업 (JSON)</h3>
        <p className="muted">
          데이터는 이 브라우저의 IndexedDB에 저장됩니다(기존 localStorage 데이터는 자동 이전). 브라우저를 바꾸거나
          기록을 지우면 사라지므로 주기적으로 내보내 보관하세요.
          {state.lastBackupAt
            ? `마지막 백업: ${new Date(state.lastBackupAt).toLocaleString("ko-KR")} (14일이 지나면 오늘 큐에 백업 과제가 뜹니다.) `
            : "아직 백업 기록이 없습니다. 지금 한 번 내보내 두세요. "}
          문제 {state.questions.length}개 · 풀이 {state.attempts.length}건 ·
          카드 {state.cards.length}장 · 답안 {state.answers.length}건 ·
          조문 {state.statutes.length}개
          <br />
          자필 답안 파일(PDF·이미지) 본문은 이 기기에만 보관되므로 이 백업에도
          포함되지 않습니다. 파일 메타데이터·페이지 첨삭 메모·채점 텍스트만
          백업되며, 원본 파일은 따로 보관하세요. 작성 중인 논술·자필 전사·
          계산·모의 초안은 백업 JSON·ZIP에 함께 담겨 가져오기로 복원됩니다.
          다만 동기화에는 초안이 포함되지 않고, 오늘 목표·테마 같은 기기
          설정도 이 브라우저에만 있습니다.
          <br />
          자필 원본 보관: {handwrittenEntries.length}문항 ·{" "}
          {formatStorageBytes(handwrittenEntries.reduce((s, e) => s + e.bytes, 0))}
          {" "}/ 예산 {formatStorageBytes(HANDWRITTEN_BUDGET_BYTES)} (초과 시 오래된 원본부터 정리)
          {handwrittenEntries.length > 0 && (
            <>
              {" "}
              <button
                className="ghost"
                onClick={() => {
                  if (!window.confirm("이 기기에 보관된 자필 원본 파일을 모두 지울까요? 전사·메모·채점 기록은 남습니다.")) return;
                  void clearAllHandwrittenFiles().then((n) => {
                    setHandwrittenEntries([]);
                    setMessage(`자필 원본 ${n}문항분을 이 기기에서 지웠습니다.`);
                  });
                }}
              >
                자필 원본 일괄 삭제
              </button>
            </>
          )}
        </p>
        <div className="row">
          <button className="primary" onClick={downloadZip}>백업 ZIP 한 번에 내보내기</button>
          <button className="ghost" onClick={download}>JSON 내보내기</button>
          <button className="ghost" onClick={downloadCalendar}>시험 일정 캘린더(.ics) 내보내기</button>
          <button className="ghost" onClick={() => fileRef.current?.click()}>
            JSON 가져오기 (기존 데이터 교체)
          </button>
          {snapshotCandidates.length > 0 && (
            <span className="muted">
              교체 전 보관본 {snapshotCandidates.length}벌 (초안 포함, 최신순):{" "}
              {snapshotCandidates.map((candidate, i) => (
                <button
                  key={`${candidate.source}-${candidate.id}`}
                  className="ghost"
                  onClick={() => void restoreSnapshot(candidate)}
                >
                  {i + 1}. {candidate.capturedAt
                    ? new Date(candidate.capturedAt).toLocaleString("ko-KR")
                    : "시각 없음"}
                  {candidate.source === "idb-single" ? " (단일)" : candidate.source === "local" ? " (폴백)" : ""}
                </button>
              ))}
            </span>
          )}
          <button className="ghost" onClick={downloadTsv} disabled={state.cards.length === 0}>
            암기 카드 TSV 내보내기 (Anki용)
          </button>
          <button className="ghost" onClick={() => downloadCsv("questions")} disabled={state.questions.length === 0}>
            1차 문제 CSV 내보내기
          </button>
          <button className="ghost" onClick={() => downloadCsv("cards")} disabled={state.cards.length === 0}>
            암기 카드 CSV 내보내기
          </button>
          <button className="ghost" onClick={() => downloadCsv("wrong")} disabled={state.wrongNotes.length === 0}>
            오답 노트 CSV 내보내기
          </button>
          <button className="ghost" onClick={() => downloadCsv("answers")} disabled={state.answers.length === 0}>
            논술 답안·채점 CSV 내보내기
          </button>
          <button className="ghost" onClick={() => downloadCsv("study")} disabled={(state.studyLogs ?? []).length === 0}>
            공부 기록 CSV 내보내기
          </button>
          <button className="ghost" onClick={() => { setCsvKind("questions"); csvRef.current?.click(); }}>
            1차 문제 CSV 가져오기 (추가)
          </button>
          <button className="ghost" onClick={() => { setCsvKind("cards"); csvRef.current?.click(); }}>
            암기 카드 CSV 가져오기 (추가)
          </button>
          <input
            ref={csvRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            aria-label="CSV 파일"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importCsv(f);
              e.target.value = "";
            }}
          />
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            style={{ display: "none" }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = "";
            }}
          />
        </div>
        {typeof window !== "undefined" && appQrValue(window.location.origin) && (
          <details className="app-qr">
            <summary>휴대폰으로 앱 열기 (QR)</summary>
            <div className="row" style={{ alignItems: "center", gap: 16 }}>
              <QRCodeSVG value={appQrValue(window.location.origin)} size={72} aria-label="앱 주소 QR 코드" />
              <p className="muted" style={{ margin: 0 }}>
                휴대폰으로 이 QR을 찍으면 앱 주소가 열립니다. QR에는 주소만 담기고
                학습 데이터나 키는 담기지 않습니다. 데이터 이동은 백업 JSON이나 동기화를 쓰세요.
              </p>
            </div>
          </details>
        )}
        {snapshotWarning && (
          <div className="banner danger" role="alert">{snapshotWarning}</div>
        )}
        {message && <div className="banner" role="status">{message}</div>}
      </div>

      {/* 배치 30 통합: 보조 카드는 접이식 그룹으로 묶는다. */}
      <details className="today-group">
        <summary>
          <span>연결 상태 · 기기 간 동기화 · 요약 내보내기</span>
          <span className="muted">환경변수 설정 여부, Supabase 동기화, 자비스 요약</span>
        </summary>
      <div className="card">
        <h3>연결 상태</h3>
        <p className="muted">
          서버 환경변수의 설정 여부만 보여줍니다. 키·비밀번호 값은 표시하지
          않습니다. 등록 후에는 재배포(로컬은 서버 재시작)해야 반영됩니다.
        </p>
        {connError && <div className="banner danger" role="alert">{connError}</div>}
        {conn ? (
          <>
            <table>
              <tbody>
                {conn.items.map((item) => (
                  <tr key={item.key}>
                    <td>
                      {item.label}
                      <br />
                      <span className="muted">{CONNECTION_GUIDE[item.key] ?? ""}</span>
                    </td>
                    <td>
                      <span className={`badge ${item.configured ? "good" : "danger"}`}>
                        {item.configured ? "설정됨" : "미설정"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted">
              AI 우선순위: 로컬 AI → Gemini → Anthropic → OpenAI 순으로 설정된
              첫 제공자를 씁니다.{" "}
              {conn.aiProvider
                ? `지금은 ${conn.aiProvider}가 설정돼 AI 채점·튜터를 시도하고, 호출이 실패하면 다음 제공자나 규칙 기반 자가 채점(참고용)으로 대체합니다.`
                : "지금은 AI 키가 없어 규칙 기반 자가 채점(참고용)으로 동작합니다."}{" "}
              키를 넣는 것은 본인 선택이며 과금은 자동으로 활성화되지 않습니다.
              {!conn.gateEnabled &&
                " 비밀번호 게이트가 꺼져 있으니 배포 환경이면 APP_PASSWORD를 꼭 설정하세요."}
            </p>
          </>
        ) : (
          !connError && <p className="muted">불러오는 중...</p>
        )}
        <div className="row">
          <button className="ghost" onClick={() => void loadStatus()}>
            연결 상태 새로고침
          </button>
        </div>
      </div>

      <div className="card">
        <h3>기기 간 동기화 (Supabase)</h3>
        <p className="muted">
          풀이·오답·답안·카드 진행 같은 학습 기록을 서버 한 곳에 올려 다른
          기기에서 내려받는 방식입니다. 기출 본문은 각 기기에서 공개 자료 팩으로
          다시 받으므로 동기화에 싣지 않습니다(직접 고친 기출과 북마크는 포함).
          자동 동기화가 아니라 버튼을 누를 때만 오갑니다. 설정 순서: Supabase
          프로젝트 생성 → docs/supabase-schema.sql 실행 → 환경변수
          SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY 등록 → 재배포.
          {syncBase
            ? ` 이 기기가 마지막으로 확인한 서버 업로드: ${new Date(syncBase).toLocaleString("ko-KR")}.`
            : " 이 기기에서는 아직 동기화한 적이 없습니다."}{" "}
          다른 기기가 먼저 올렸으면 업로드 전에 충돌을 알리고 서버 시각을
          보여줍니다. 자필 답안 파일 본문은 동기화에도 포함되지 않습니다.
        </p>
        <p className="muted">
          지금 업로드하면 약 {(syncBytes / 1_000_000).toFixed(2)}MB가 올라갑니다(상한 4MB).
          기록은 풀이 {state.attempts.length.toLocaleString("ko-KR")}건 · 답안{" "}
          {state.answers.length.toLocaleString("ko-KR")}건 · 카드{" "}
          {state.cards.length.toLocaleString("ko-KR")}장이며, 자동 삭제 없이
          쌓입니다. 상한에 닿기 전에 백업 JSON을 보관하세요.
          {syncBytes > 3_000_000
            ? " 상한에 가까워지고 있어, 오래된 기록이 쌓이면 업로드가 막힐 수 있습니다. 백업 JSON을 따로 보관하세요."
            : ""}
        </p>
        <div className="row">
          <button className="primary" disabled={syncBusy} onClick={() => void syncUpload()}>
            지금 업로드 (이 기기 → 서버)
          </button>
          <button className="ghost" disabled={syncBusy} onClick={() => void syncDownload()}>
            지금 다운로드 (서버 → 이 기기, 기존 데이터 교체)
          </button>
        </div>
      </div>

      <div className="card">
        <h3>자비스 요약 내보내기</h3>
        <p className="muted">
          오늘 큐·진행률·과락위험·복습카드·최근 점수를 마크다운/JSON으로
          만듭니다. 읽기 전용 요약이라 복원·가져오기는 할 수 없습니다(복원은
          JSON 백업 사용).
        </p>
        <div className="row">
          <button className="primary" onClick={() => void copySummary()}>
            요약 마크다운 복사
          </button>
          <button className="ghost" onClick={() => downloadSummary("md")}>
            요약 .md 내려받기
          </button>
          <button className="ghost" onClick={() => downloadSummary("json")}>
            요약 .json 내려받기
          </button>
        </div>
        <details>
          <summary>요약 미리보기</summary>
          <pre style={{ whiteSpace: "pre-wrap" }}>{summaryText("md")}</pre>
        </details>
      </div>

      <div className="card">
        <h3>저장 방식 안내</h3>
        <p className="muted">
          기본 저장은 이 브라우저의 IndexedDB이고, JSON/CSV 백업과 위 Supabase
          동기화(선택)를 함께 쓸 수 있습니다. 동기화를 켜도 자동 저장은
          브라우저에 먼저 되므로, 기기를 바꿀 때는 업로드/다운로드를 눌러야
          합니다. 변경은 약 0.4초 모아 한 번에 저장하고, 탭을 숨기거나
          닫을 때 즉시 저장을 시도합니다. 다만 강제 종료·브라우저
          크래시 때는 마지막 0.4초 안팎의 기록이 사라질 수 있습니다.
          IndexedDB 저장이 실패하면 localStorage 폴백을 시도하지만,
          데이터가 커서 공간이 부족하면 저장하지 못하고 화면에 알립니다.
        </p>
      </div>
      </details>
    </section>
  );
}
