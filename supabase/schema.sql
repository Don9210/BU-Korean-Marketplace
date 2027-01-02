-- =====================================================================
-- bu-market DB 설계도 (테이블 8개 + 접근 규칙(RLS) + trigger)
--
-- 실행 방법: Supabase 대시보드 → SQL Editor → 이 파일 전체를 붙여 넣고 Run.
-- 여러 번 실행해도 안전하다. (이미 있는 것은 건너뛰거나 새로 덮어쓴다)
-- 셋이 함께 쓰는 공유 파일이다. 고치면 단톡에 한 줄 남긴다.
--
-- 용어
--   RLS(Row Level Security, 접근 규칙): "누가 어느 줄을 읽고 쓸 수 있는지"를 DB 가 직접 검사
--   trigger(트리거): 데이터가 바뀔 때 DB 가 자동으로 실행하는 함수
--   auth.uid(): 지금 요청을 보낸 로그인 사용자의 id
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. 준비: 화면(API)에서 직접 부를 수 없는 내부 함수용 공간
-- ---------------------------------------------------------------------
create schema if not exists private;
grant usage on schema private to authenticated;


-- ---------------------------------------------------------------------
-- 1. 테이블 8개 (여덟 번째 daily_visits 는 함수와 함께 7번에 있다)
-- ---------------------------------------------------------------------

-- 1-1. profiles: 사용자 (가입하면 trigger 가 자동으로 한 줄 만든다)
create table if not exists public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  email           text not null,
  nickname        text unique,                 -- 첫 로그인 직후에는 비어 있다
  rating_avg      numeric(3, 2),               -- 평점이 없으면 null → "아직 평가 없음"
  rating_count    int not null default 0,
  completed_count int not null default 0,
  avatar_url      text,                        -- 프로필 사진 주소(선택). 비어 있으면 닉네임 첫 글자 동그라미를 보여 준다
  avatar_color    smallint,                    -- 동그라미 색 번호 1~8(선택). 비어 있으면 화면이 사용자 id 로 자동으로 정한다
  created_at      timestamptz not null default now(),
  constraint profiles_nickname_length check (char_length(btrim(nickname)) between 2 and 20)
);

-- 프로필 사진·동그라미 색 (2027-01-02). 이미 만들어진 DB 에 칸을 추가한다
--   · 사진은 "profile-images" 저장소의 "<내 사용자 id>/파일이름" 에 한 장만 둔다 (6번). 주소는 trigger(4-7)가 검사한다
--   · 색은 정해진 8가지의 번호만 들어간다. 실제 색은 화면 코드(src/lib/avatar.ts)에 있다
--   운영자가 부적절한 프로필 사진을 지우는 방법 (Supabase 대시보드):
--     1) Table Editor → profiles → 그 사람 줄의 avatar_url 값을 복사해 둔 뒤 NULL 로 바꾸고 저장
--        (바로 닉네임 첫 글자 동그라미로 바뀐다. 본인이 다시 올릴 수는 있다)
--     2) Storage → profile-images → 그 사람 id 이름의 폴더 → 안의 파일을 지운다
--        (1번만 하면 주소를 아는 사람에게는 사진이 계속 열린다. 파일까지 지워야 한다)
--     계정 신고(1-6)에서 사유가 '부적절한 프로필(사진·닉네임)'이면 reported_user_id 가 그 사람의 id 다
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists avatar_color smallint;
alter table public.profiles drop constraint if exists profiles_avatar_color;
alter table public.profiles add constraint profiles_avatar_color check (avatar_color is null or avatar_color between 1 and 8);

-- 닉네임은 대소문자만 다른 것도 같은 이름으로 본다. (Kim 이 있으면 kim, KIM 은 만들 수 없다)
-- 저장되는 모양은 쓴 그대로다. 이미 만들어진 DB 에도 이 한 줄로 추가된다. (2026-11-24)
create unique index if not exists profiles_nickname_lower_key on public.profiles (lower(btrim(nickname)));

-- 1-2. listings: 판매 글
create table if not exists public.listings (
  id                  uuid primary key default gen_random_uuid(),
  seller_id           uuid not null references public.profiles (id) on delete cascade,
  title               text not null,
  price               int  not null,           -- 달러 정수. 0 = 무료 나눔
  price_krw           int,                     -- 선택. "원화로도 받아요" 금액(원). 비우면 달러로만 거래
  negotiable          boolean not null default false,  -- "가격 제안 받아요" 표시. 무료 나눔에는 켤 수 없다
  category            text not null,
  place               text not null,
  place_detail        text,                    -- 장소가 '기타'일 때 직접 적은 곳 (예: CAS 건물 앞). 그 밖에는 비운다
  description         text not null default '',
  image_urls          text[] not null,
  status              text not null default 'available',
  buyer_id            uuid references public.profiles (id) on delete set null,
  seller_completed_at timestamptz,             -- 판매자가 "거래완료"를 누른 시각
  buyer_confirmed_at  timestamptz,             -- 구매자가 확인한 시각
  reported            boolean not null default false,
  hidden              boolean not null default false,  -- 판매자가 숨긴 글. 홈 목록에만 안 나온다 (주소로는 열린다)
  published_at        timestamptz not null default now(),  -- 목록에 올라온 시각. 끌어올리면 지금으로 바뀐다. 홈 최신순의 기준
  available_from      date,                    -- 거래 가능 날짜(보스턴 날짜). 비어 있으면 지금 바로 거래 가능. 글은 날짜 전에도 모두에게 보인다
  created_at          timestamptz not null default now(),
  constraint listings_title_length  check (char_length(btrim(title)) between 1 and 60),
  constraint listings_price_range   check (price >= 0),
  constraint listings_price_krw     check (price_krw is null or (price_krw > 0 and price > 0)),
  constraint listings_category      check (category in ('가구', '주방용품', '교재', '전자기기', '의류', '기타')),
  constraint listings_place         check (place in ('GSU 앞', 'Warren Towers 앞', 'Mugar 도서관 앞', 'FitRec 앞', '기타')),
  constraint listings_place_detail  check (place_detail is null or (place = '기타' and char_length(btrim(place_detail)) between 1 and 30)),
  constraint listings_description   check (char_length(description) <= 2000),
  constraint listings_image_count   check (cardinality(image_urls) between 1 and 5),
  constraint listings_status        check (status in ('available', 'reserved', 'completed')),
  constraint listings_buyer_not_me  check (buyer_id is null or buyer_id <> seller_id)
);

-- 이미 만들어진 DB 에 나중에 추가된 변경 (새 DB 에서는 위 정의와 같아서 아무 일도 일어나지 않는다)
--   2026-11-23: 원화 가격 칸(price_krw) 추가, 사진 최대 3장 → 5장
alter table public.listings add column if not exists price_krw int;
alter table public.listings drop constraint if exists listings_price_krw;
alter table public.listings add constraint listings_price_krw
  check (price_krw is null or (price_krw > 0 and price > 0));
alter table public.listings drop constraint if exists listings_image_count;
alter table public.listings add constraint listings_image_count
  check (cardinality(image_urls) between 1 and 5);
--   2026-11-23: 거래 장소에 "FitRec 앞" 추가
alter table public.listings drop constraint if exists listings_place;
alter table public.listings add constraint listings_place
  check (place in ('GSU 앞', 'Warren Towers 앞', 'Mugar 도서관 앞', 'FitRec 앞', '기타'));
--   2026-11-26: 장소가 '기타'일 때 직접 적는 칸(place_detail) 추가. 예전 '기타' 글은 비어 있어도 된다
alter table public.listings add column if not exists place_detail text;
alter table public.listings drop constraint if exists listings_place_detail;
alter table public.listings add constraint listings_place_detail
  check (place_detail is null or (place = '기타' and char_length(btrim(place_detail)) between 1 and 30));

--   2026-12-26: "가격 제안 받아요" 표시(negotiable) 추가. 예전 글은 모두 꺼짐. 무료 나눔(price = 0)에는 켤 수 없다
alter table public.listings add column if not exists negotiable boolean not null default false;
alter table public.listings drop constraint if exists listings_negotiable;
alter table public.listings add constraint listings_negotiable
  check (not negotiable or price > 0);

--   2026-12-26: 숨기기(hidden) 추가. 글을 지우지 않고 홈 목록에서만 내린다. 예전 글은 모두 보이는 상태
alter table public.listings add column if not exists hidden boolean not null default false;

--   2026-12-26: 공개 시각(published_at) 추가 — 끌어올리기에 쓴다. 홈 목록의 최신순은 이 시각 기준
--     · 끌어올리기: 공개 시각을 지금으로 바꾼다. 3일에 한 번, 판매중인 글만 (4-1 trigger 가 검사)
--     · 예전 글은 등록 시각(created_at)을 공개 시각으로 삼는다
alter table public.listings add column if not exists published_at timestamptz;
update public.listings set published_at = created_at where published_at is null;
alter table public.listings alter column published_at set default now();
alter table public.listings alter column published_at set not null;
create index if not exists listings_published_at_idx on public.listings (published_at desc);

--   2026-12-28: 예약 게시(정한 시각까지 판매자만 보는 글)를 없애고 거래 가능 날짜(available_from)로 바꿈
--     · 글은 바로 모두에게 보이고, "○월 ○일부터 거래 가능"만 표시한다. 미리 구매자를 구할 수 있다
--     · 날짜는 보스턴 날짜. 오늘이거나 지난 날짜는 비운다. 120일 뒤까지 (4-1 trigger 가 검사)
--     · 아직 공개 전이던 예약 글은 지금 공개하고, 예약 시각의 날짜를 거래 가능 날짜로 옮긴다
alter table public.listings add column if not exists available_from date;
update public.listings
  set available_from = (published_at at time zone 'America/New_York')::date, published_at = now()
  where published_at > now();

-- 1-3. comments: 비밀댓글 (parent_id 가 비어 있으면 댓글, 있으면 그 댓글의 답글)
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  parent_id  uuid references public.comments (id) on delete cascade,
  body       text not null,
  is_secret  boolean not null default true,   -- true = 비밀댓글(판매자와 당사자만), false = 공개 댓글(로그인한 모두)
  created_at timestamptz not null default now(),
  constraint comments_body_length check (char_length(btrim(body)) between 1 and 1000)
);

--   2026-12-26: 공개 댓글 추가. is_secret 이 false 면 로그인한 모두가 읽는다. 예전 댓글은 모두 비밀
--     · 답글은 원 댓글을 따라간다 (4-3 trigger). 한번 쓴 댓글은 공개/비밀을 바꿀 수 없다 (수정 권한이 내용뿐)
alter table public.comments add column if not exists is_secret boolean not null default true;

-- 1-4. ratings: 평점 (거래 하나에서 한 사람이 한 번만)
create table if not exists public.ratings (
  id         uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  rater_id   uuid not null references public.profiles (id) on delete cascade,  -- 평가한 사람
  ratee_id   uuid not null references public.profiles (id) on delete cascade,  -- 평가받은 사람
  score      int  not null,
  created_at timestamptz not null default now(),
  constraint ratings_score_range check (score between 1 and 5),
  constraint ratings_once_per_deal unique (listing_id, rater_id)
);

-- 1-5. favorites: 관심 (누가 어떤 글에 하트를 눌렀는지. 한 사람이 한 글에 한 번만) (2026-12-26)
--   글이나 사용자가 지워지면 관심도 함께 지워진다
create table if not exists public.favorites (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

-- 1-6. reports: 신고 (2026-12-26)
--   글 신고(comment_id 비어 있음), 댓글 신고(comment_id 있음), 계정 신고(reported_user_id 있음) 세 가지.
--   한 사람이 같은 글·같은 댓글·같은 계정을 한 번만
--   글 신고: 서로 다른 3명이 신고하면 trigger(4-5)가 그 글의 reported 를 켜서 글이 내려간다
--   댓글 신고: 자동으로 일어나는 일은 없다. 운영자가 보고 처리한다 (비밀댓글은 볼 수 있는 사람이 둘뿐이라 3명이 모일 수 없다)
--     · 신고된 댓글 내용은 comment_body 에 복사해 둔다. 글쓴이가 댓글을 지워도 신고 내용은 남는다
--     · 문제 있는 댓글: comments 에서 그 댓글(id = comment_id)을 지운다
--   계정 신고 (2027-01-02): 자동으로 일어나는 일은 없다. 운영자가 보고 처리한다
--     · listing_id 를 비워 둔다. 어느 글에서 신고했든 그 글이 지워져도 신고는 남는다
--     · 신고 당시의 닉네임을 reported_nickname 에 복사해 둔다. 닉네임을 바꿔도 신고 내용은 남는다
--   운영자가 하는 일 (Supabase 대시보드 → Table Editor):
--     · 신고 확인: reports 표에서 사유(reason)와 설명(detail)을 본다. comment_id 가 있으면 댓글 신고,
--       reported_user_id 가 있으면 계정 신고다 (profiles 에서 id 가 같은 줄이 그 사람이다)
--     · 문제없는 글 되살리기: reports 에서 그 글의 글 신고 줄을 지우고, listings 에서 그 글의 reported 를 false 로
--       (신고 줄을 안 지우면 다음 신고 한 번에 다시 내려간다)
--     · 문제 있는 글: listings 에서 그 글을 지운다
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  listing_id  uuid references public.listings (id) on delete cascade,  -- 글·댓글 신고에는 꼭 있고, 계정 신고에는 비어 있다
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  comment_id  uuid,                        -- 댓글 신고일 때만. 댓글이 지워져도 신고는 남도록 연결(FK)은 걸지 않는다
  comment_body text,                       -- 신고 당시의 댓글 내용. DB 가 직접 복사한다 (4-5)
  reported_user_id  uuid,                  -- 계정 신고일 때만. 신고된 사람. 계정이 지워져도 신고는 남도록 연결(FK)은 걸지 않는다
  reported_nickname text,                  -- 신고 당시의 닉네임. DB 가 직접 복사한다 (4-5)
  reason      text not null,
  detail      text not null default '',
  created_at  timestamptz not null default now(),
  constraint reports_detail_length check (char_length(detail) <= 300)
);
-- 이미 만들어진 DB 에 계정 신고용 칸을 추가한다 (2027-01-02)
alter table public.reports add column if not exists reported_user_id uuid;
alter table public.reports add column if not exists reported_nickname text;
alter table public.reports alter column listing_id drop not null;
-- 글·댓글 신고에는 글(listing_id)이 꼭 있어야 하고, 계정 신고에는 글·댓글이 없어야 한다
alter table public.reports drop constraint if exists reports_target;
alter table public.reports add constraint reports_target check (
  (reported_user_id is null and listing_id is not null)
  or (reported_user_id is not null and listing_id is null and comment_id is null)
);
-- 사유는 글·댓글 신고와 계정 신고가 서로 다르다
alter table public.reports drop constraint if exists reports_reason;
alter table public.reports add constraint reports_reason check (
  (reported_user_id is null and reason in ('사기 의심', '금지 품목', '부적절한 내용', '기타'))
  or (reported_user_id is not null and reason in ('사기 의심', '부적절한 프로필(사진·닉네임)', '괴롭힘·욕설', '기타'))
);
-- 한 사람이 같은 글을 한 번만, 같은 댓글을 한 번만, 같은 계정을 한 번만 신고한다
create unique index if not exists reports_once_per_user_idx on public.reports (reported_user_id, reporter_id) where reported_user_id is not null;
create unique index if not exists reports_once_per_listing_idx on public.reports (listing_id, reporter_id) where comment_id is null;
create unique index if not exists reports_once_per_comment_idx on public.reports (comment_id, reporter_id) where comment_id is not null;

-- 1-7. feedback: 사용자 의견 (2026-12-28)
--   앱을 쓰면서 불편한 점, 있었으면 하는 기능을 운영자에게 보낸다. "내 활동" 맨 아래의 "의견 보내기"
--   보내기만 할 수 있다. 화면에서는 읽지 않는다 (다른 사람의 의견은 물론 내가 보낸 것도 다시 보여 주지 않는다)
--   한 사람이 하루(24시간)에 10개까지 (4-6 trigger 가 검사)
--   운영자가 하는 일 (Supabase 대시보드 → Table Editor → feedback):
--     · 최신 의견부터 보려면 created_at 을 내림차순으로 정렬한다
--     · 누가 보냈는지는 user_id 로 profiles 에서 찾는다
create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null,
  body       text not null,
  created_at timestamptz not null default now(),
  constraint feedback_kind check (kind in ('불편한 점', '있었으면 하는 기능', '기타')),
  constraint feedback_body_length check (char_length(btrim(body)) between 1 and 1000)
);
create index if not exists feedback_created_at_idx on public.feedback (created_at desc);

-- 자주 찾는 기준에 색인(index)을 달아 목록이 빨리 뜨게 한다
create index if not exists listings_created_at_idx on public.listings (created_at desc);
create index if not exists listings_seller_id_idx  on public.listings (seller_id);
create index if not exists listings_buyer_id_idx   on public.listings (buyer_id);
create index if not exists comments_listing_id_idx on public.comments (listing_id, created_at);
create index if not exists comments_author_id_idx  on public.comments (author_id);
create index if not exists comments_parent_id_idx  on public.comments (parent_id);
create index if not exists ratings_ratee_id_idx    on public.ratings (ratee_id);
create index if not exists favorites_listing_id_idx on public.favorites (listing_id);


-- ---------------------------------------------------------------------
-- 2. 가입 규칙: @bu.edu 만 가입 + 가입하면 profiles 한 줄 자동 생성
-- ---------------------------------------------------------------------

-- 2-1. 이메일이 @bu.edu 로 끝나지 않으면 가입(또는 이메일 변경)을 거부한다
create or replace function private.require_bu_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null or lower(new.email) not like '%@bu.edu' then
    raise exception 'bu.edu 이메일만 가입할 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists require_bu_email on auth.users;
create trigger require_bu_email
  before insert or update of email on auth.users
  for each row execute function private.require_bu_email();

-- 2-2. 가입이 되면 profiles 에 한 줄을 만든다 (닉네임은 프로필 설정 화면에서 채운다)
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, lower(new.email))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists handle_new_user on auth.users;
create trigger handle_new_user
  after insert on auth.users
  for each row execute function private.handle_new_user();


-- ---------------------------------------------------------------------
-- 3. 접근 규칙에서 쓰는 도우미 함수
--    (comments 규칙 안에서 comments 를 다시 읽으면 무한 반복이 되므로 함수로 뺀다)
-- ---------------------------------------------------------------------

-- 이 글의 판매자 id
create or replace function private.listing_seller_id(p_listing_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select seller_id from public.listings where id = p_listing_id;
$$;

-- 이 댓글의 작성자 id
create or replace function private.comment_author_id(p_comment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select author_id from public.comments where id = p_comment_id;
$$;


-- 지금 로그인한 사람이 이 글을 볼 수 있는지 (글 읽기 규칙 5-2 와 같은 기준)
--   신고로 내려간 글은 판매자와 구매자만 본다. 댓글 규칙(5-3)이 이 함수로 글과 같은 기준을 쓴다. (2026-12-28 추가)
create or replace function private.can_see_listing(p_listing_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.listings l
    where l.id = p_listing_id
      and (not l.reported or l.seller_id = auth.uid() or l.buyer_id = auth.uid())
  );
$$;

-- 접근 규칙 안에서 로그인 사용자가 이 함수들을 부를 수 있게 한다
grant execute on function private.listing_seller_id(uuid) to authenticated;
grant execute on function private.comment_author_id(uuid) to authenticated;
grant execute on function private.can_see_listing(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. trigger: 화면 코드가 규칙을 어기지 못하게 DB 가 직접 지킨다
-- ---------------------------------------------------------------------

-- 4-0. listings: 사진 주소는 이 앱의 사진 저장소(listing-images)에서, 판매자 본인 폴더에 올린 것만 쓸 수 있다
--   화면을 거치지 않고 직접 요청해 다른 서버의 주소를 넣는 것을 막는다. (2026-12-28 추가)
--   이 프로젝트의 주소는 로그인 정보(JWT 의 iss)에서 읽는다. 읽지 못하면 Supabase 주소 모양인지만 본다.
create or replace function private.check_listing_images(urls text[], seller uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  iss  text := coalesce(auth.jwt() ->> 'iss', '');
  host text := '[a-z0-9]+[.]supabase[.]co';
  url  text;
begin
  if iss ~ '^https://[a-z0-9]+[.]supabase[.]co/auth/v1$' then
    host := replace(substring(iss from '^https://(.*)/auth/v1$'), '.', '[.]');
  end if;
  foreach url in array urls loop
    if url is null
      or url !~ ('^https://' || host || '/storage/v1/object/public/listing-images/' || seller::text || '/[A-Za-z0-9._-]+$') then
      raise exception '사진은 이 앱에서 올린 것만 쓸 수 있습니다.';
    end if;
  end loop;
end;
$$;

-- 4-1. listings: 거래 상태 규칙
--   · 새 글은 항상 "판매중"으로 시작한다
--   · 판매자: "거래완료"로 바꾸려면 댓글 단 사람 중에서 구매자를 골라야 한다
--   · 판매자: "예약중"으로 바꿀 때 댓글 단 사람 중에서 예약 상대를 고를 수 있다(선택). buyer_id 칸을 같이 쓴다 (2026-12-28 추가)
--   · 구매자: "거래 확인"(buyer_confirmed_at)만 할 수 있다
--   · 구매자가 확인한 뒤에는 상태와 구매자를 바꿀 수 없다
create or replace function private.guard_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid    uuid := auth.uid();
  result public.listings;
  today  date := (now() at time zone 'America/New_York')::date;  -- 보스턴의 오늘 날짜
begin
  if tg_op = 'INSERT' then
    new.status              := 'available';
    new.buyer_id            := null;
    new.seller_completed_at := null;
    new.buyer_confirmed_at  := null;
    new.reported            := false;
    -- 등록 시각과 공개 시각은 항상 지금이다 (화면이 보낸 값은 무시. 나중에 공개되는 예약 게시는 없다)
    new.created_at   := now();
    new.published_at := now();
    -- 로그인 사용자가 올린 글은 사진 주소를 검사한다 (대시보드에서 넣는 경우는 통과)
    if uid is not null then
      perform private.check_listing_images(new.image_urls, new.seller_id);
    end if;
    -- 거래 가능 날짜: 오늘이거나 지난 날짜는 비운다. 120일 뒤까지
    if new.available_from is not null then
      if new.available_from <= today then
        new.available_from := null;
      elsif new.available_from > today + 120 then
        raise exception '거래 가능 날짜는 120일 뒤까지만 고를 수 있습니다.';
      end if;
    end if;
    return new;
  end if;

  -- 신고가 3건 쌓여 4-5 trigger 가 글을 내리는 경우: reported 만 바꾸고 나머지는 그대로 둔다
  -- (이 표시는 4-5 함수 안에서만 켜지고, 그 요청이 끝나면 사라진다)
  if current_setting('private.reporting', true) = '1' then
    result := old;
    result.reported := new.reported;
    return result;
  end if;

  -- 로그인 사용자가 아닌 경우(대시보드, 서버 함수)는 그대로 통과
  if uid is null then
    return new;
  end if;

  -- 누구도 바꿀 수 없는 값
  new.id         := old.id;
  new.seller_id  := old.seller_id;
  new.created_at := old.created_at;
  new.reported   := old.reported;

  if uid = old.seller_id then
    -- 신고로 내려간 글은 판매자가 고칠 수 없다 (내용·사진·상태·숨기기 모두). 운영자가 신고 당시 그대로 확인할 수 있게 한다
    if old.reported then
      raise exception '신고로 내려간 글은 고칠 수 없습니다. 운영자가 확인하고 있어요.';
    end if;

    -- 판매자는 구매자 확인 시각을 건드릴 수 없다
    new.buyer_confirmed_at := old.buyer_confirmed_at;

    -- 공개 시각을 바꾸는 경우는 끌어올리기뿐이다: 3일에 한 번, 판매중인 글만. 시각은 DB 가 지금으로 정한다
    new.published_at := coalesce(new.published_at, old.published_at);
    if new.published_at is distinct from old.published_at then
      if old.status <> 'available' or new.status <> 'available' then
        raise exception '판매중인 글만 끌어올릴 수 있습니다.';
      end if;
      if old.published_at > now() - interval '3 days' then
        raise exception '끌어올리기는 3일에 한 번만 할 수 있습니다.';
      end if;
      new.published_at := now();
    end if;

    -- 사진을 바꾸는 경우: 주소를 다시 검사한다
    if new.image_urls is distinct from old.image_urls then
      perform private.check_listing_images(new.image_urls, old.seller_id);
    end if;

    -- 거래 가능 날짜를 바꾸는 경우: 오늘이거나 지난 날짜는 비운다. 120일 뒤까지
    if new.available_from is distinct from old.available_from and new.available_from is not null then
      if new.available_from <= today then
        new.available_from := null;
      elsif new.available_from > today + 120 then
        raise exception '거래 가능 날짜는 120일 뒤까지만 고를 수 있습니다.';
      end if;
    end if;

    -- 구매자가 이미 확인한 거래: 상태·구매자 고정 (제목·설명 등은 고칠 수 있다)
    if old.buyer_confirmed_at is not null then
      new.status              := old.status;
      new.buyer_id            := old.buyer_id;
      new.seller_completed_at := old.seller_completed_at;
      return new;
    end if;

    if new.status = 'completed' then
      if new.buyer_id is null then
        raise exception '구매자를 선택해야 거래완료로 바꿀 수 있습니다.';
      end if;
      -- 댓글 단 사람인지는 거래완료로 바꾸거나 구매자를 바꾸는 순간에만 검사한다
      -- (그 뒤에 댓글이 지워져도 제목 수정·숨기기는 계속 할 수 있게)
      if (old.status <> 'completed' or old.buyer_id is distinct from new.buyer_id) and not exists (
        select 1 from public.comments c
        where c.listing_id = old.id and c.author_id = new.buyer_id
      ) then
        raise exception '이 글에 댓글을 단 사람만 구매자로 선택할 수 있습니다.';
      end if;
      if old.status <> 'completed' or old.buyer_id is distinct from new.buyer_id then
        new.seller_completed_at := now();
      else
        new.seller_completed_at := old.seller_completed_at;
      end if;
    elsif new.status = 'reserved' then
      -- 예약중: 예약 상대(buyer_id)는 비워도 되고, 고른다면 댓글 단 사람 중에서 고른다
      new.seller_completed_at := null;
      if new.buyer_id is not null
        and (old.status <> 'reserved' or old.buyer_id is distinct from new.buyer_id)
        and not exists (
          select 1 from public.comments c
          where c.listing_id = old.id and c.author_id = new.buyer_id
        ) then
        raise exception '이 글에 댓글을 단 사람에게만 예약할 수 있습니다.';
      end if;
    else
      -- 판매중으로 되돌리면 구매자·예약 상대 선택도 지운다
      new.buyer_id            := null;
      new.seller_completed_at := null;
    end if;
    return new;
  end if;

  if uid = old.buyer_id then
    if old.status <> 'completed' then
      raise exception '거래완료 상태인 글만 확인할 수 있습니다.';
    end if;
    -- 구매자는 "확인"만 할 수 있다. 다른 값은 원래대로 둔다.
    result := old;
    result.buyer_confirmed_at := coalesce(old.buyer_confirmed_at, now());
    return result;
  end if;

  raise exception '이 글을 수정할 권한이 없습니다.';
end;
$$;

drop trigger if exists guard_listing on public.listings;
create trigger guard_listing
  before insert or update on public.listings
  for each row execute function private.guard_listing();

-- 4-2. listings: 구매자가 확인하면 양쪽 거래 완료 횟수 +1
create or replace function private.count_completed_deal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set completed_count = completed_count + 1
  where id in (new.seller_id, new.buyer_id);
  return new;
end;
$$;

drop trigger if exists count_completed_deal on public.listings;
create trigger count_completed_deal
  after update on public.listings
  for each row
  when (old.buyer_confirmed_at is null and new.buyer_confirmed_at is not null)
  execute function private.count_completed_deal();

-- 4-3. comments: 답글은 1단계만, 같은 글 안에서만. 수정은 내용(body)만.
create or replace function private.guard_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent public.comments;
begin
  if tg_op = 'INSERT' then
    -- 작성 시각은 항상 지금이다 (화면이 보낸 값은 무시)
    new.created_at := now();

    -- 아래 세 가지는 화면도 지키지만, 화면을 거치지 않은 요청도 막으려고 DB 에서 한 번 더 검사한다 (2026-12-28 추가)
    -- 대시보드(운영자)에서 넣을 때는 검사하지 않는다
    if auth.uid() is not null then
      -- 같은 사람이 동시에 보낸 요청은 한 줄로 세운다 (탭 두 개로 동시에 보내도 아래 검사를 피하지 못하게)
      perform pg_advisory_xact_lock(hashtextextended(new.author_id::text, 0));

      -- (1) 한 사람이 하루(24시간)에 댓글·답글 합쳐 100개까지 (알림 메일 도배 방지)
      if (select count(*) from public.comments c
          where c.author_id = new.author_id and c.created_at > now() - interval '24 hours') >= 100 then
        raise exception '댓글은 하루에 100개까지 쓸 수 있습니다.';
      end if;

      if new.parent_id is null then
        -- (2) 거래가 끝난 글에는 새 댓글을 달 수 없다 (이미 있는 댓글의 답글은 된다)
        if exists (select 1 from public.listings l where l.id = new.listing_id and l.status = 'completed') then
          raise exception '거래가 끝난 글에는 새 댓글을 달 수 없습니다.';
        end if;
        -- (3) 한 사람의 비밀 대화는 글마다 하나
        if new.is_secret and exists (
          select 1 from public.comments c
          where c.listing_id = new.listing_id and c.author_id = new.author_id
            and c.parent_id is null and c.is_secret
        ) then
          raise exception '이 글에는 이미 비밀 대화가 있습니다. 그 댓글에 답글을 달아 주세요.';
        end if;
      end if;
    end if;

    if new.parent_id is not null then
      select * into parent from public.comments where id = new.parent_id;
      if not found then
        raise exception '원 댓글을 찾을 수 없습니다.';
      end if;
      if parent.parent_id is not null then
        raise exception '답글에는 다시 답글을 달 수 없습니다. 원 댓글에 답글을 달아 주세요.';
      end if;
      if parent.listing_id <> new.listing_id then
        raise exception '다른 글의 댓글에는 답글을 달 수 없습니다.';
      end if;
      -- 답글의 공개/비밀은 원 댓글을 따라간다 (화면이 보낸 값은 무시)
      new.is_secret := parent.is_secret;
    end if;
    return new;
  end if;

  -- UPDATE: 내용만 바꿀 수 있다
  new.id         := old.id;
  new.listing_id := old.listing_id;
  new.author_id  := old.author_id;
  new.parent_id  := old.parent_id;
  new.is_secret  := old.is_secret;
  new.created_at := old.created_at;
  return new;
end;
$$;

drop trigger if exists guard_comment on public.comments;
create trigger guard_comment
  before insert or update on public.comments
  for each row execute function private.guard_comment();

-- 4-4. ratings: 평점이 들어오거나 지워지면 평가받은 사람의 평균·개수를 다시 계산
--   글이나 계정이 지워져 평점이 함께 지워질 때도 다시 계산한다. 남은 평점이 없으면 평균은 비운다. (2026-12-28: 지워질 때 추가)
create or replace function private.refresh_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid;
begin
  if tg_op = 'DELETE' then
    target := old.ratee_id;
  else
    target := new.ratee_id;
  end if;

  update public.profiles p
  set rating_count = s.cnt,
      rating_avg   = s.avg
  from (
    select count(*)::int as cnt, round(avg(score), 2) as avg
    from public.ratings
    where ratee_id = target
  ) s
  where p.id = target;
  return null;
end;
$$;

drop trigger if exists refresh_rating on public.ratings;
create trigger refresh_rating
  after insert or delete on public.ratings
  for each row execute function private.refresh_rating();

-- 4-5. reports
--   댓글 신고: 신고 당시의 댓글 내용을 comment_body 에 복사한다 (화면이 보낸 값은 믿지 않는다)
--   계정 신고: 신고 당시의 닉네임을 reported_nickname 에 복사한다
create or replace function private.fill_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at   := now();  -- 신고 시각은 항상 지금이다 (화면이 보낸 값은 무시)
  new.comment_body := null;
  if new.comment_id is not null then
    select c.body into new.comment_body
    from public.comments c
    where c.id = new.comment_id and c.listing_id = new.listing_id;
    if not found then
      raise exception '신고할 댓글을 찾을 수 없습니다.';
    end if;
  end if;
  new.reported_nickname := null;
  if new.reported_user_id is not null then
    select p.nickname into new.reported_nickname
    from public.profiles p
    where p.id = new.reported_user_id;
    if not found then
      raise exception '신고할 사용자를 찾을 수 없습니다.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists fill_report on public.reports;
create trigger fill_report
  before insert on public.reports
  for each row execute function private.fill_report();

--   글 신고: 서로 다른 3명이 신고하면 그 글을 내린다 (listings.reported = true)
--   내려간 글은 판매자와 구매자만 볼 수 있다 (5-2). 되살리기는 운영자가 한다 (1-6 설명)
create or replace function private.hide_reported_listing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 글 신고만 센다 (댓글 신고와 계정 신고는 글을 내리지 않는다)
  if new.comment_id is null and new.reported_user_id is null and new.listing_id is not null
    and (select count(*) from public.reports r where r.listing_id = new.listing_id and r.comment_id is null) >= 3 then
    perform set_config('private.reporting', '1', true);
    update public.listings set reported = true where id = new.listing_id and not reported;
    perform set_config('private.reporting', '', true);
  end if;
  return new;
end;
$$;

drop trigger if exists hide_reported_listing on public.reports;
create trigger hide_reported_listing
  after insert on public.reports
  for each row execute function private.hide_reported_listing();

-- 4-7. profiles: 프로필 사진 주소는 이 앱의 사진 저장소(profile-images)에서, 본인 폴더에 올린 것만 쓸 수 있다 (2027-01-02)
--   listings 의 사진 주소 검사(4-0)와 같은 방식이다. 대시보드에서 넣는 경우는 통과한다
create or replace function private.guard_profile_avatar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  iss  text := coalesce(auth.jwt() ->> 'iss', '');
  host text := '[a-z0-9]+[.]supabase[.]co';
begin
  if auth.uid() is null or new.avatar_url is null then
    return new;
  end if;
  if iss ~ '^https://[a-z0-9]+[.]supabase[.]co/auth/v1$' then
    host := replace(substring(iss from '^https://(.*)/auth/v1$'), '.', '[.]');
  end if;
  if new.avatar_url !~ ('^https://' || host || '/storage/v1/object/public/profile-images/' || new.id::text || '/[A-Za-z0-9._-]+$') then
    raise exception '프로필 사진은 이 앱에서 올린 것만 쓸 수 있습니다.';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_avatar on public.profiles;
create trigger guard_profile_avatar
  before insert or update of avatar_url on public.profiles
  for each row execute function private.guard_profile_avatar();

-- 4-6. feedback: 한 사람이 하루(24시간)에 10개까지만 보낼 수 있다 (도배 방지)
create or replace function private.limit_feedback()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.feedback f
      where f.user_id = new.user_id and f.created_at > now() - interval '24 hours') >= 10 then
    raise exception '의견은 하루에 10개까지 보낼 수 있습니다.';
  end if;
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists limit_feedback on public.feedback;
create trigger limit_feedback
  before insert on public.feedback
  for each row execute function private.limit_feedback();


-- ---------------------------------------------------------------------
-- 5. 접근 규칙 (RLS)
--    규칙이 없는 동작은 전부 막힌다. 비로그인(anon)은 아무것도 못 한다.
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.comments enable row level security;
alter table public.ratings  enable row level security;
alter table public.favorites enable row level security;
alter table public.reports   enable row level security;
alter table public.feedback  enable row level security;

-- 권한(grant): "이 역할이 이 표에 어떤 동작을 시도할 수 있는가". 규칙(policy)보다 먼저 검사된다.
-- 먼저 전부 거두고, 필요한 것만 다시 준다. (프로젝트 기본 설정이 무엇이든 결과가 같아진다)
revoke all on public.profiles, public.listings, public.comments, public.ratings, public.favorites, public.reports, public.feedback from anon, authenticated;

-- profiles 는 이메일(email) 칸만 빼고 읽게 한다. 이메일은 다른 가입자에게 보이면 안 된다.
-- 내 이메일은 화면이 로그인 정보에서 가져오고, 알림 메일을 보내는 서버 함수는 관리자 역할로 읽는다.
-- 주의: 이 때문에 화면에서 profiles 를 select('*') 로 요청하면 실패한다. 칸 이름을 적어서 요청할 것.
grant select (id, nickname, rating_avg, rating_count, completed_count, created_at, avatar_url, avatar_color)
  on public.profiles to authenticated;
grant update (nickname, avatar_url, avatar_color) on public.profiles to authenticated;

grant select, insert, delete on public.listings to authenticated;
grant update (title, price, price_krw, negotiable, category, place, place_detail, description, image_urls, status, buyer_id, buyer_confirmed_at, hidden, published_at, available_from)
  on public.listings to authenticated;

grant select, insert, delete on public.comments to authenticated;
grant update (body)          on public.comments to authenticated;

grant select, insert         on public.ratings  to authenticated;

grant select, insert, delete on public.favorites to authenticated;

grant select, insert         on public.reports   to authenticated;

grant insert                 on public.feedback  to authenticated;  -- 읽기 권한은 주지 않는다

-- 서버 함수(Edge Function, 댓글 알림 메일)는 관리자 역할로 모든 표를 쓴다
grant all on public.profiles, public.listings, public.comments, public.ratings, public.favorites, public.reports, public.feedback to service_role;

-- 5-1. profiles
--   읽기: 로그인 사용자 누구나 (이메일 칸 제외, 위 grant 참고) / 수정: 본인의 닉네임·프로필 사진·동그라미 색만
--   completed_count, rating_avg, rating_count 는 trigger 만 바꾼다
drop policy if exists "profiles: 로그인 사용자 읽기" on public.profiles;
create policy "profiles: 로그인 사용자 읽기" on public.profiles
  for select to authenticated
  using (true);

drop policy if exists "profiles: 본인만 수정" on public.profiles;
create policy "profiles: 본인만 수정" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- 5-2. listings
--   읽기: 로그인 사용자 누구나. 단 신고로 내려간 글(reported)은 판매자(와 구매자)만
--   등록: 본인 이름으로만
--   수정: 판매자, 그리고 구매자(확인만 — 4-1 trigger 가 제한) / 삭제: 판매자, 확정 전까지만
drop policy if exists "listings: 로그인 사용자 읽기" on public.listings;
create policy "listings: 로그인 사용자 읽기" on public.listings
  for select to authenticated
  using (
    seller_id = auth.uid()
    or buyer_id = auth.uid()
    or not reported
  );

drop policy if exists "listings: 본인 이름으로 등록" on public.listings;
create policy "listings: 본인 이름으로 등록" on public.listings
  for insert to authenticated
  with check (seller_id = auth.uid());

drop policy if exists "listings: 판매자 수정, 구매자 확인" on public.listings;
create policy "listings: 판매자 수정, 구매자 확인" on public.listings
  for update to authenticated
  using (seller_id = auth.uid() or buyer_id = auth.uid())
  with check (seller_id = auth.uid() or buyer_id = auth.uid());

drop policy if exists "listings: 판매자 삭제" on public.listings;
create policy "listings: 판매자 삭제" on public.listings
  for delete to authenticated
  -- 신고로 내려간 글은 판매자가 지울 수 없다. 운영자가 확인할 글·댓글·신고 기록이 함께 사라지기 때문이다 (2026-12-28 추가)
  using (seller_id = auth.uid() and buyer_confirmed_at is null and not reported);

-- 5-3. comments (비밀댓글 + 공개 댓글)
--   읽기: 공개 댓글은 로그인 사용자 누구나. 비밀댓글은 그 글의 판매자, 댓글 작성자 본인, 답글이면 원 댓글 작성자
--   쓰기: 본인 이름으로만. 답글은 그 글의 판매자 또는 원 댓글 작성자만
--   수정·삭제: 작성자만 (수정은 내용만)
--   신고로 내려간 글의 댓글은 그 글을 볼 수 있는 사람(판매자·구매자)만 읽고 쓴다 (2026-12-28 추가)
drop policy if exists "comments: 당사자만 읽기" on public.comments;
create policy "comments: 당사자만 읽기" on public.comments
  for select to authenticated
  using (
    private.can_see_listing(listing_id)
    and (
      not is_secret
      or author_id = auth.uid()
      or private.listing_seller_id(listing_id) = auth.uid()
      or (parent_id is not null and private.comment_author_id(parent_id) = auth.uid())
    )
  );

drop policy if exists "comments: 본인 이름으로 쓰기" on public.comments;
create policy "comments: 본인 이름으로 쓰기" on public.comments
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and private.can_see_listing(listing_id)
    and (
      parent_id is null
      or private.listing_seller_id(listing_id) = auth.uid()
      or private.comment_author_id(parent_id) = auth.uid()
    )
  );

drop policy if exists "comments: 작성자만 수정" on public.comments;
create policy "comments: 작성자만 수정" on public.comments
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

drop policy if exists "comments: 작성자만 삭제" on public.comments;
create policy "comments: 작성자만 삭제" on public.comments
  for delete to authenticated
  using (author_id = auth.uid());

-- 5-4. ratings
--   읽기: 평가한 사람과 평가받은 사람
--   쓰기: 구매자가 확인한 거래에서, 판매자 ↔ 구매자가 서로에게만. 수정·삭제 없음
drop policy if exists "ratings: 당사자만 읽기" on public.ratings;
create policy "ratings: 당사자만 읽기" on public.ratings
  for select to authenticated
  using (rater_id = auth.uid() or ratee_id = auth.uid());

drop policy if exists "ratings: 확정된 거래의 상대만 평가" on public.ratings;
create policy "ratings: 확정된 거래의 상대만 평가" on public.ratings
  for insert to authenticated
  with check (
    rater_id = auth.uid()
    and exists (
      select 1
      from public.listings l
      where l.id = listing_id
        and l.buyer_confirmed_at is not null
        and (
          (l.seller_id = auth.uid() and l.buyer_id = ratee_id)
          or (l.buyer_id = auth.uid() and l.seller_id = ratee_id)
        )
    )
  );

-- 5-5. favorites (관심)
--   읽기·추가·취소 모두 본인 것만. 누가 어떤 글을 관심에 담았는지는 다른 사람(판매자 포함)에게 보이지 않는다
--   내 글에는 관심을 누를 수 없다
drop policy if exists "favorites: 본인 것만 읽기" on public.favorites;
create policy "favorites: 본인 것만 읽기" on public.favorites
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "favorites: 본인 이름으로 추가" on public.favorites;
create policy "favorites: 본인 이름으로 추가" on public.favorites
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and private.listing_seller_id(listing_id) is distinct from auth.uid()
  );

drop policy if exists "favorites: 본인 것만 취소" on public.favorites;
create policy "favorites: 본인 것만 취소" on public.favorites
  for delete to authenticated
  using (user_id = auth.uid());

-- 5-6. reports (신고)
--   읽기: 본인이 한 신고만 (화면에 "신고한 글이에요"를 보여 주려고). 판매자도 누가 신고했는지 볼 수 없다
--   쓰기: 본인 이름으로만. 수정·삭제 없음 (운영자는 대시보드에서 관리)
--     · 글 신고: 남의 글에만
--     · 댓글 신고: 내가 볼 수 있는 남의 댓글에만 (안쪽 select 가 내 접근 규칙으로 걸러진다)
--     · 계정 신고: 내가 아닌 계정에만. 글·댓글 없이
drop policy if exists "reports: 본인 것만 읽기" on public.reports;
create policy "reports: 본인 것만 읽기" on public.reports
  for select to authenticated
  using (reporter_id = auth.uid());

drop policy if exists "reports: 본인 이름으로 남의 글만 신고" on public.reports;
drop policy if exists "reports: 본인 이름으로 남의 글·댓글만 신고" on public.reports;
drop policy if exists "reports: 본인 이름으로 남의 글·댓글·계정만 신고" on public.reports;
create policy "reports: 본인 이름으로 남의 글·댓글·계정만 신고" on public.reports
  for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and (
      (reported_user_id is null and listing_id is not null and comment_id is null
        and private.listing_seller_id(listing_id) is distinct from auth.uid())
      or (reported_user_id is not null and listing_id is null and comment_id is null
        and reported_user_id <> auth.uid())
      or (reported_user_id is null and comment_id is not null and exists (
        select 1 from public.comments c
        where c.id = reports.comment_id
          and c.listing_id = reports.listing_id
          and c.author_id <> auth.uid()
      ))
    )
  );

-- 5-7. feedback (사용자 의견)
--   쓰기: 본인 이름으로만. 읽기·수정·삭제 규칙은 없다 (운영자는 대시보드에서 본다)
drop policy if exists "feedback: 본인 이름으로 보내기" on public.feedback;
create policy "feedback: 본인 이름으로 보내기" on public.feedback
  for insert to authenticated
  with check (user_id = auth.uid());


-- ---------------------------------------------------------------------
-- 6. 사진 저장소 (Storage)
--    사진은 "listing-images" 버킷의 "<내 사용자 id>/파일이름" 경로에 올린다.
--    공개 버킷: 사진 주소(URL)를 아는 사람은 로그인 없이도 사진을 볼 수 있다.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'listing-images',
  'listing-images',
  true,
  5 * 1024 * 1024,                                -- 한 장에 최대 5MB (압축 후 기준으로 넉넉함)
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists "listing-images: 내 폴더에 올리기" on storage.objects;
create policy "listing-images: 내 폴더에 올리기" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'listing-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "listing-images: 내 사진 지우기" on storage.objects;
create policy "listing-images: 내 사진 지우기" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'listing-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 사진을 지우려면 "지우기" 규칙만으로는 부족하다. Storage 는 지우기 전에
-- 그 파일을 먼저 찾아보기 때문에, 내 폴더의 파일을 읽는 규칙도 있어야 한다.
drop policy if exists "listing-images: 내 사진 읽기" on storage.objects;
create policy "listing-images: 내 사진 읽기" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'listing-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 프로필 사진 저장소 (2027-01-02)
--    "profile-images" 버킷의 "<내 사용자 id>/파일이름" 경로에 올린다. 화면이 256px JPEG(약 30KB)로 줄여서 올린다.
--    저장소에서도 크기(200KB)와 형식(JPEG)을 제한한다. 공개 버킷이라 주소를 아는 사람은 로그인 없이도 볼 수 있다.
--    덮어쓰기 규칙은 없다. 사진을 바꾸면 새 이름으로 올리고 예전 파일을 지운다(예전 사진이 계속 보이지 않게).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-images', 'profile-images', true, 200 * 1024, array['image/jpeg'])
on conflict (id) do update set public = true, file_size_limit = 200 * 1024, allowed_mime_types = array['image/jpeg'];

drop policy if exists "profile-images: 내 폴더에 올리기" on storage.objects;
create policy "profile-images: 내 폴더에 올리기" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "profile-images: 내 사진 지우기" on storage.objects;
create policy "profile-images: 내 사진 지우기" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- 지우기 전에 파일을 먼저 찾아보기 때문에 내 폴더를 읽는 규칙도 필요하다 (listing-images 와 같다)
drop policy if exists "profile-images: 내 사진 읽기" on storage.objects;
create policy "profile-images: 내 사진 읽기" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );


-- ---------------------------------------------------------------------
-- 7. 방문 기록 (2026-12-31)
--    로그인한 회원이 어느 날 몇 번 앱을 열었는지만 남긴다. 본 글·검색어·IP 는 저장하지 않는다.
--    화면은 이 표를 직접 읽거나 쓸 수 없고, 아래 record_visit() 함수만 부를 수 있다.
--    운영자는 대시보드(Table Editor → daily_visits)에서 본다.
-- ---------------------------------------------------------------------

-- 7-1. daily_visits: 회원 한 명당 하루에 한 줄. 회원이 지워지면 기록도 함께 지워진다
create table if not exists public.daily_visits (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  day          date not null,                  -- 보스턴 날짜 (America/New_York)
  visits       int  not null default 1,        -- 그날의 방문 횟수 (30분 넘게 쉬었다 오면 +1)
  last_seen_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- 접근 규칙(RLS)을 켜고 규칙은 하나도 만들지 않는다 = 화면에서는 전부 막힌다
alter table public.daily_visits enable row level security;
revoke all on public.daily_visits from anon, authenticated;
grant all on public.daily_visits to service_role;

-- 7-2. record_visit(): 지금 로그인한 사람의 오늘 방문을 적는다
--   누구인지는 auth.uid() 로만 정한다. 받는 값이 없어서 남의 이름으로 적을 수 없다.
--   on conflict: 여러 탭에서 동시에 불려도 오류 없이 한 줄에 차례로 반영된다
create or replace function public.record_visit()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_now     timestamptz := clock_timestamp();
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.';
  end if;

  insert into public.daily_visits as d (user_id, day, visits, last_seen_at)
  values (v_user_id, (v_now at time zone 'America/New_York')::date, 1, v_now)
  on conflict (user_id, day) do update
    set visits = d.visits
          + case when d.last_seen_at < excluded.last_seen_at - interval '30 minutes' then 1 else 0 end,
        last_seen_at = greatest(d.last_seen_at, excluded.last_seen_at);
end;
$$;

-- 함수는 만들면 누구나 실행할 수 있는 것이 기본값이라, 먼저 거두고 로그인한 사람에게만 준다
revoke all on function public.record_visit() from public, anon;
grant execute on function public.record_visit() to authenticated;


-- ---------------------------------------------------------------------
-- 8. 여기서 하지 않는 것 (대시보드에서 따로 설정)
--   · 댓글 알림 메일: Database Webhook(comments INSERT) → Edge Function → Resend
--   · 인증 코드 메일: Authentication → SMTP 설정(Resend), 이메일 OTP 6자리
-- ---------------------------------------------------------------------
