/**
 * 연결 상태 판정 (서버 전용 라우트에서 사용).
 * 환경변수 "존재 여부"만 반환한다. 값은 어떤 경우에도 포함하지 않는다.
 * 공백만 있는 값은 미설정으로 본다.
 */

export interface ConnectionItem {
  /** 환경변수 이름 */
  key: string;
  /** 화면 표시 이름 */
  label: string;
  configured: boolean;
  /** 선택 항목이면 없어도 기본 동작이 된다 */
  optional: boolean;
}

export interface ConnectionStatus {
  items: ConnectionItem[];
  /** 비밀번호 게이트가 켜져 있는지 */
  gateEnabled: boolean;
  /** AI 채점에 실제로 쓰일 제공자 (우선순위 순 첫 번째 키). 없으면 null = 규칙 기반 */
  aiProvider: "local" | "gemini" | "anthropic" | "openai" | null;
  lawConfigured: boolean;
  /** Supabase 동기화에 필요한 두 값이 모두 있는지 */
  syncConfigured: boolean;
}

const DEFINITIONS: { key: string; label: string; optional: boolean }[] = [
  { key: "APP_PASSWORD", label: "비밀번호 게이트", optional: false },
  { key: "LOCAL_AI_BASE_URL", label: "서버 경유 로컬 AI 주소 (터널·자체 호스팅, 선택)", optional: true },
  { key: "LOCAL_AI_MODEL", label: "서버 경유 로컬 AI 모델명 (선택)", optional: true },
  { key: "LOCAL_AI_API_KEY", label: "서버 경유 로컬 AI 키 (선택)", optional: true },
  { key: "GEMINI_API_KEY", label: "Gemini API 키 (AI 채점 2순위)", optional: true },
  { key: "ANTHROPIC_API_KEY", label: "Anthropic API 키 (AI 채점 3순위)", optional: true },
  { key: "OPENAI_API_KEY", label: "OpenAI API 키 (AI 채점 4순위)", optional: true },
  { key: "GEMINI_MODEL", label: "Gemini 모델명 (선택)", optional: true },
  { key: "ANTHROPIC_MODEL", label: "Anthropic 모델명 (선택)", optional: true },
  { key: "OPENAI_MODEL", label: "OpenAI 모델명 (선택)", optional: true },
  { key: "LAW_API_OC", label: "국가법령정보 인증값 (OC)", optional: true },
  { key: "SUPABASE_URL", label: "Supabase 프로젝트 URL (동기화)", optional: true },
  {
    key: "SUPABASE_SERVICE_ROLE_KEY",
    label: "Supabase 서비스롤 키 (동기화, 서버 전용)",
    optional: true,
  },
];

export function isConfigured(
  env: Record<string, string | undefined>,
  key: string,
): boolean {
  return (env[key] ?? "").trim().length > 0;
}

export function connectionStatus(
  env: Record<string, string | undefined>,
): ConnectionStatus {
  const items = DEFINITIONS.map((d) => ({
    ...d,
    configured: isConfigured(env, d.key),
  }));
  const aiProvider =
    isConfigured(env, "LOCAL_AI_BASE_URL") && isConfigured(env, "LOCAL_AI_MODEL")
      ? ("local" as const)
      : isConfigured(env, "GEMINI_API_KEY")
    ? ("gemini" as const)
    : isConfigured(env, "ANTHROPIC_API_KEY")
      ? ("anthropic" as const)
      : isConfigured(env, "OPENAI_API_KEY")
        ? ("openai" as const)
        : null;
  return {
    items,
    gateEnabled: isConfigured(env, "APP_PASSWORD"),
    aiProvider,
    lawConfigured: isConfigured(env, "LAW_API_OC"),
    syncConfigured:
      isConfigured(env, "SUPABASE_URL") &&
      isConfigured(env, "SUPABASE_SERVICE_ROLE_KEY"),
  };
}
