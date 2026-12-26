# AGENTS.md — AI 작업 지시문 (bu-market)

> 이 파일은 Claude Code, Codex 등 AI 코딩 도구가 가장 먼저 읽는 규칙이다.
> 아래 규칙은 팀이 이미 결정한 것이다. 더 좋은 방식이 보여도 **제안만 하고, 규칙과 다르게 구현하지 마라.**
> 팀원은 모두 코딩 초심자다. 설명은 짧고 쉽게, 용어는 한글(영어) 병기로.
> 전체 규칙은 팀 규칙서(BU_중고거래_팀_개발_규칙서 v3)에 있고, 충돌하면 규칙서가 우선이다.

## 프로젝트

- BU 한인 유학생용 캠퍼스 중고거래 **모바일 웹앱**. bu.edu 이메일 인증 사용자끼리만 거래.
- 핵심 흐름: **인증 → 등록 → 검색 → 비밀댓글로 연락 → 거래 완료 → 평점**.
- 팀: BU LIKELION 6기 (신동준 · 이동원 · 이준성). 4주 MVP. 봄학기에 Capacitor로 앱스토어 전환 예정.

## 기술 스택 — 바꾸지 마라

- 프론트: **Vite + React + TypeScript + Tailwind CSS**. Next.js 사용 금지(봄학기 Capacitor 포장 때문).
- 백엔드: **Supabase** (Auth, Postgres, Storage, Edge Functions). 별도 서버 없음.
- 메일 발송: **Resend** (인증 코드 메일은 Supabase SMTP 설정으로, 댓글 알림 메일은 Supabase Edge Function에서 Resend API 호출).
- 배포: **Vercel** (GitHub main에 push하면 자동 배포). 코드 저장: GitHub.
- 화면은 **폰(모바일)을 기준으로** 만들고, 넓은 화면(PC·태블릿, 768px 이상)에서는 Tailwind 의 `md:` 로 배치만 넓힌다(위 메뉴, 격자 목록, 2단 상세). 폰 화면이 달라지면 안 된다. (2026-11-21 어드바이저 피드백으로 변경)
- 폴더: `src/` 아래에 `pages/`, `components/`, `lib/`(supabase 클라이언트), `supabase/`(schema.sql, functions/).

## 인증

- **이메일 OTP 6자리 코드 방식.** Supabase `signInWithOtp` → `verifyOtp`. 매직 링크(이메일 링크 로그인) 사용 금지. Clerk 등 외부 로그인 서비스 사용 금지.
- **@bu.edu 이메일만** 가입 가능. 검사는 두 군데: 화면(안내 문구용) + DB(`before-user-created` Auth Hook 또는 trigger, 보안용). 화면 검사만으로 끝내지 마라.
- 첫 로그인 후 **닉네임 입력 필수**. 비밀번호 화면은 없다. 닉네임은 겹칠 수 없고, 대소문자만 다른 이름(Kim / kim)도 겹치는 것으로 본다(DB 규칙).
- 예외(시연 기간만): 로그인 화면의 **체험 계정 버튼**(`DemoLogin`). 도메인 연결 전이라 인증 메일을 못 보내는 동안만 쓴다. `VITE_DEMO_PASSWORD` 를 비우면 꺼진다. 실제 공개 전에 반드시 끈다. 방법: `docs/demo-accounts.md`
- 로그인 상태는 브라우저에 유지한다.

## 지금 있는 기능

> 아래는 지금까지 만든 기능의 규칙이다. "이 6개만 만든다"는 제한은 없앴다(2026-12-26, 4주 MVP 범위가 끝남). 새 기능을 추가할 수 있고, 추가하면 여기에 규칙을 적는다.

1. **bu.edu 이메일 인증** — 이메일 입력 → 6자리 코드 → 닉네임 설정
2. **물건 등록·수정·삭제** — 사진 1~5장(업로드 전 브라우저 압축), 제목, 가격(달러) + 선택으로 원화 가격, 카테고리, 거래 장소, 설명. 내 글만 수정·삭제
3. **목록 & 검색/필터** — 최신순, 카테고리 필터, 키워드 검색(ilike), 가격 낮은 순 정렬. 거래완료 글은 회색 + 맨 아래
4. **상세 페이지 + 비밀댓글** — 판매자 닉네임·인증 뱃지·거래 완료 횟수·평점 표시. 댓글은 전부 비밀댓글(글쓴이와 그 댓글 작성자만 열람). 1단계 답글만(답글의 답글은 없음). 단, 한 댓글 아래에 글쓴이와 그 댓글 작성자가 답글을 여러 번 주고받을 수 있다 — 시간·장소 조율은 전부 이 댓글 안에서 한다(카톡 ID 등 외부 연락처를 요구하지 않는다). 댓글 입력란 안내 문구: "댓글은 판매자와 나만 볼 수 있어요". 새 댓글이 달리면 글쓴이에게, 답글이 달리면 **답글을 쓴 사람의 상대방**에게(글쓴이가 쓰면 원 댓글 작성자에게, 원 댓글 작성자가 쓰면 글쓴이에게) **이메일 알림**. 상세 화면을 열어 둔 동안에는 10초마다 새 댓글을 자동으로 다시 가져온다(실시간 채팅이 아니라 단순 새로고침. Supabase Realtime 은 쓰지 않는다)
5. **거래 상태 & 완료 확인** — 판매자가 판매중/예약중/거래완료 변경. 완료 시 댓글 단 사람 중 구매자 선택 → 구매자가 확인 → 양쪽 `completed_count` +1 (DB trigger)
6. **평점/리뷰** — 양쪽 확인이 끝난 거래에서 상대를 1~5점 평가(거래당 1회). 프로필에 평균 평점 표시. 평점이 없으면 "아직 평가 없음"

7. **관심(하트)** — 상세 화면에서 하트를 눌러 글을 관심에 담고, 다시 누르면 뺀다. 내 글에는 버튼이 없다. "내 활동"의 관심 목록에서 모아 본다(최근에 담은 순서). 누가 관심에 담았는지는 본인만 볼 수 있고 판매자에게도 보이지 않는다. 관심 개수 표시·알림은 없다. (2026-12-26 추가)

8. **가격 제안 표시(네고)** — 글 등록·수정에서 "가격 제안 받아요"를 체크하면 목록에 "제안 가능", 상세에 "가격 제안 가능"이 보인다. 표시만 하는 기능이고, 실제 제안은 댓글로 한다(제안 금액 입력 칸은 없다). 무료 나눔에는 체크가 없다. (2026-12-26 추가)

9. **숨기기** — 판매자가 상세 화면에서 "목록에서 숨기기"를 누르면 글이 홈 목록에서만 빠진다. 글·댓글·관심·거래 기록은 그대로이고, 주소를 아는 사람과 댓글 단 사람은 계속 열 수 있다(접근 규칙으로 막지 않는다). 내 활동의 내 판매 글에는 "숨김"으로 보이고, 같은 버튼으로 다시 보이게 한다. (2026-12-26 추가)

10. **신고** — 글 신고와 댓글 신고. 사유(사기 의심 / 금지 품목 / 부적절한 내용 / 기타) 선택 + 설명(선택, 300자). 한 사람이 같은 글·같은 댓글을 한 번만. 누가 신고했는지는 본인과 운영자만 본다. (2026-12-26 추가)
    - 글: 남의 글 상세 화면 맨 아래 "이 글 신고하기". 서로 다른 3명이 신고하면 DB trigger 가 `listings.reported` 를 켜고, 그 글은 판매자와 구매자만 볼 수 있다.
    - 댓글: 남이 쓴 댓글 아래 "신고". 비밀댓글에도 있다. 자동으로 일어나는 일은 없고 운영자가 확인한다. 신고 당시 댓글 내용은 DB 가 `comment_body` 에 복사해 둔다. 공개 댓글을 만들면 같은 버튼을 그대로 쓴다.
    - 운영자(팀원 3명)는 Supabase 대시보드에서 확인·되살리기·삭제한다(방법은 `schema.sql` 1-6). 관리자 화면, 사용자 신고, 차단, 신고 알림 메일은 아직 없다.

11. **평가 유도** — 평가는 여전히 선택이고 막지 않는다. 대신 눈에 띄게 한다: (1) 상세 화면에서 거래가 확정되면 그 자리에 별점 칸이 뜬다("나중에"로 접을 수 있음, 판매자에게도 보임). (2) 내 활동에서 거래를 확인하면 평가할 거래로 내려간다. (3) 평가할 거래가 남아 있으면 내 활동 맨 위에 "평가를 기다리는 거래가 N건 있어요"가 계속 보인다. (4) 메뉴 "내 활동"에 확인할 거래 + 평가할 거래 개수가 빨간 숫자로 붙는다. 독촉 알림(메일·푸시)은 없다. (2026-12-26 추가)
12. **금지 품목·안전 안내** — 글 등록·수정 화면 위에 "올릴 수 없는 물건(술, 약, 가품)"과 "먼저 돈을 보내 달라는 요청 주의" 문구. 문구만 있고 자동으로 막지는 않는다. (2026-12-26 추가)

## 만들지 않는 기능 — 제안도 하지 마라

실시간 채팅, 푸시 알림, 학교 선택, 결제·에스크로, 배송, 지도, 학생증 스캔, 관리자 승인, 독촉 알림, PC 전용 레이아웃.

## 고정 값 (코드에 상수로)

- 카테고리: `가구 / 주방용품 / 교재 / 전자기기 / 의류 / 기타`
- 거래 장소: `GSU 앞 / Warren Towers 앞 / Mugar 도서관 앞 / FitRec 앞 / 기타`. `기타`를 고르면 장소를 직접 적는다(필수, 30자 이내, `place_detail`). 목록·상세에는 `기타` 대신 적은 장소를 보여 준다. 집 주소 대신 캠퍼스 안 공공장소를 적도록 안내한다
- 상태: `available`(판매중) / `reserved`(예약중) / `completed`(거래완료)
- 사진 최대 5장. 가격은 달러 정수, 0 = "무료 나눔".
- 원화 가격(`price_krw`)은 선택 입력. "원화로도 받아요"라는 뜻이며 판매자가 금액을 직접 적는다(자동 환산 없음). 무료 나눔에는 적지 않는다.

## DB — 테이블 6개만. 더 필요하면 먼저 물어봐라

```
profiles  (id uuid PK → auth.users, email, nickname unique, rating_avg numeric null,
           rating_count int default 0, completed_count int default 0, created_at)
listings  (id uuid PK, seller_id → profiles, title, price int, negotiable bool default false, category, place, description,
           image_urls text[], status default 'available', buyer_id → profiles null,
           seller_completed_at null, buyer_confirmed_at null, reported bool default false, hidden bool default false, created_at)
comments  (id uuid PK, listing_id → listings, author_id → profiles, parent_id → comments null,
           body, created_at)
ratings   (id uuid PK, listing_id → listings, rater_id → profiles, ratee_id → profiles,
           score int 1~5, created_at, unique(listing_id, rater_id))
favorites (user_id → profiles, listing_id → listings, created_at, PK(user_id, listing_id))
reports   (id uuid PK, listing_id → listings, reporter_id → profiles, comment_id null, comment_body null,
           reason, detail, created_at, 같은 글·같은 댓글은 한 사람이 한 번만)
```

RLS(접근 규칙)는 반드시 DB에 넣는다:
- 로그인 사용자만 `listings`, `profiles` 읽기. 비로그인은 아무것도 못 본다.
- `comments` 읽기는 그 글의 `seller_id` 본인, `author_id` 본인, 또는 답글인 경우 원 댓글(`parent_id`)의 작성자 본인만(구매자가 판매자의 답글을 볼 수 있어야 한다). 삽입은 본인 `author_id`로만. 답글 삽입은 그 글의 `seller_id` 또는 원 댓글 작성자만. 수정·삭제는 작성자만.
- `listings` 수정·삭제는 `seller_id` 본인만. `buyer_confirmed_at`만 `buyer_id` 본인이 쓸 수 있다.
- `ratings` 삽입은 `buyer_confirmed_at`이 있는 글에서, rater가 그 글의 seller 또는 buyer일 때만.
- `reports` 읽기는 본인 `reporter_id` 것만, 삽입은 본인 이름으로 남의 글 또는 내가 볼 수 있는 남의 댓글에만. 수정·삭제 없음.
- `listings` 중 `reported` 가 켜진 글은 `seller_id`, `buyer_id` 본인만 읽는다.
- `favorites` 읽기·삽입·삭제는 본인 `user_id` 것만. 내 글에는 삽입할 수 없다.
- `profiles` 수정은 본인만. `completed_count`, `rating_avg`, `rating_count`는 trigger가 갱신한다. 화면 코드에서 직접 올리지 마라.
- `auth.users` 생성 시 이메일이 `@bu.edu`로 끝나지 않으면 거부.
- SQL은 `supabase/schema.sql`에 보관한다.

## 거래 완료 규칙 (그대로 구현)

1. 구매자가 비밀댓글 → `comments` 기록 + 판매자에게 이메일 알림. 판매자 답글 → 구매자에게 알림. 구매자가 같은 댓글에 다시 답글 → 판매자에게 알림. 이렇게 댓글 안에서 거래 약속을 잡는다.
2. 판매자가 "거래완료" → 댓글 단 사람 목록에서 구매자 선택 → `buyer_id`, `seller_completed_at` 저장, `status = completed`.
3. 구매자 "내 활동"에 "거래를 확인해 주세요" → 누르면 `buyer_confirmed_at` 저장 → trigger가 양쪽 `completed_count` +1.
4. 구매자가 확인 안 하면 그대로 둔다. 독촉·알림 없음.
5. 양쪽 확인 후 각자 "내 활동"에서 상대를 1~5점 평가(선택, 거래당 1회).

## 댓글 알림 메일

- Supabase **Database Webhook**(comments INSERT) → **Edge Function** → Resend API로 발송.
- `RESEND_API_KEY`는 **Supabase Edge Function secret**에만 둔다. 프론트 `.env`나 코드에 절대 넣지 마라.
- 메일 내용: "회원님의 글 '{제목}'에 새 댓글이 달렸습니다" + 글 링크. 댓글 본문은 메일에 넣지 않는다.

## 화면 7개 (이것만)

1 로그인(이메일) · 2 코드 입력 · 3 프로필 설정(닉네임) · 4 목록(홈) · 5 글 등록/수정 · 6 상세(+비밀댓글) · 7 내 활동(내 글, 내가 댓글 단 글, 확인 대기 거래, 평가할 거래, 관심 목록)

## 작업 방식

- **한 번에 한 가지 기능만.** 끝나면 실제 bu.edu 계정 2개로 테스트하는 방법을 알려줘라.
- 작업 시작 전 `git pull`. 끝나면 `commit` 메시지는 한글로 짧게(예: `상세 페이지 비밀댓글 추가`). push는 main에.
- 팀원 3명이 각자 다른 기능을 동시에 작업한다. 공유 파일(라우터 `App.tsx`, `package.json`, `supabase/schema.sql`, `components/`)을 고칠 땐 꼭 필요한 최소한만 바꾸고, 바꿨다고 사용자에게 알려줘라(단톡에 공유할 수 있게). 충돌(merge conflict)이 나면 양쪽 변경을 모두 살리는 방향으로 해결하고 결과를 설명해라.
- 비밀 값(키)은 `.env`에만. `.env`는 `.gitignore`에 있다. 코드·커밋에 넣지 마라. `.env.example`에는 변수 이름만.
- 내가 보낸 주요 프롬프트를 `PROMPTS.md`에 날짜·작성자와 함께 기록해라.
- 에러가 나면: 원인을 한 문장으로 쉽게 설명하고, 고치는 방법을 한 번에 하나씩.
- 패키지를 새로 추가할 때는 왜 필요한지 한 줄 설명하고 추가해라.
