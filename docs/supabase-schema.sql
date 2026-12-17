-- 감정평가사 학습 프로그램: 기기 간 동기화 테이블
--
-- 설정 순서 (사용자 작업):
--   1. https://supabase.com 에서 새 프로젝트를 만든다. (기존 다른 프로젝트와 섞지 않는다)
--   2. 프로젝트 대시보드 > SQL Editor에 이 파일 전체를 붙여넣고 실행한다.
--   3. Project Settings > API에서 Project URL과 service_role 키를 확인한다.
--      (anon 키가 아니다. service_role 키는 서버 전용이며 절대 브라우저·코드에 넣지 않는다)
--   4. Vercel 프로젝트 > Settings > Environment Variables에 등록한다:
--        SUPABASE_URL=<Project URL>
--        SUPABASE_SERVICE_ROLE_KEY=<service_role 키>
--      로컬 개발이면 .env.local에 같은 이름으로 넣는다.
--   5. 재배포 후 앱의 백업·사용량 탭 > 연결 상태에서 두 항목이 "설정됨"인지 확인한다.
--   6. 한 기기에서 "지금 업로드", 다른 기기에서 "지금 다운로드"로 옮긴다.
--
-- 보안 설계:
--   - RLS를 켜고 anon/authenticated 정책을 만들지 않는다.
--     즉 브라우저에서 anon 키로 이 테이블에 접근할 수 없다.
--   - 접근은 서버 라우트(/api/sync)가 서비스롤 키로만 하며,
--     그 라우트는 앱 비밀번호 게이트(APP_PASSWORD) 인증을 거친다.
--   - 행은 id='main' 하나만 쓴다(단일 사용자). state에 AppState 전체가 들어간다.
--     자필 답안 파일 본문은 앱 정규화 단계에서 걸러져 저장되지 않는다.

create table if not exists public.appraiser_state (
  id text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.appraiser_state enable row level security;

-- 정책을 만들지 않는 것이 의도다. 혹시 이전에 만든 정책이 있으면 제거한다.
drop policy if exists "anon access" on public.appraiser_state;
drop policy if exists "authenticated access" on public.appraiser_state;
