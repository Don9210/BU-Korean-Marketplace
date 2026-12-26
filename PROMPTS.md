# PROMPTS.md — AI에게 보낸 주요 프롬프트 기록

> 최종 결과물 요건: 사용한 프롬프트 기록. 기능 하나를 만들거나 큰 수정을 할 때마다 아래 형식으로 추가한다.
> 작은 수정("버튼 색 바꿔줘")은 안 적어도 된다. 그날 작업을 대표하는 프롬프트 1~3개면 충분하다.

형식:

```
## YYYY-MM-DD · 작성자 · 기능

프롬프트:
(보낸 내용 그대로)

결과 / 메모:
(뭐가 만들어졌는지, 수정한 점, 막혔던 것)
```

---

## 2026-11-13 · 이동원 · 저장소 초기 세팅

프롬프트:
> github.com/Don9210/BU-Korean-Marketplace 복사해와. AGENTS.md 읽고, Vite + React + TypeScript + Tailwind 프로젝트를 만들고 Supabase 연결해줘. .env에 VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY 넣을 자리 만들어줘. 다 되면 commit하고 push해줘.

결과 / 메모:
- 이 프롬프트는 그대로 보내지 않고, 아래 11-14 기록처럼 나눠서 진행함.

## 2026-11-14 · 이동원 · 화면 뼈대

프롬프트:
> (AGENTS.md 를 읽힌 뒤) 팀원 2명이 건드리기 전에 뼈대를 만들자. 화면 뼈대부터 만들어줘. schema.sql 도 만들자.

결과 / 메모:
- Vite + React + TypeScript + Tailwind 프로젝트 생성. `npm run dev` → `http://localhost:5173`
- 화면 7개를 "여기에 만들 것" 안내만 있는 빈 페이지로 만들고 `src/App.tsx` 에 주소 연결
- 공용: `components/`(AppLayout, AuthLayout, Button, PagePlaceholder, SetupBanner), `lib/`(supabase, constants, types)
- 추가한 패키지: `react-router-dom`(화면 이동), `@supabase/supabase-js`(Supabase 연결), `tailwindcss` + `@tailwindcss/vite`(스타일)
- `vercel.json`: Vercel 에서 `/me` 같은 주소로 바로 들어가도 열리게 하는 설정
- `.env` 가 비어 있어도 화면은 뜨고, 맨 위에 "Supabase 연결 전" 안내 띠가 보임
- 로그인 검사(비로그인 → /login)는 아직 없음. 기능 1(인증)에서 `App.tsx` 에 추가
- `supabase/schema.sql`: 테이블 4개, 접근 규칙(RLS), trigger, 사진 버킷(`listing-images`). 테스트용 DB 에서 규칙 58가지 확인. 실제 Supabase 에서는 아직 실행 전
- AGENTS.md 에 없던 것을 schema.sql 에 넣음: 글자 수 제한(닉네임 2~20, 제목 60, 설명 2000, 댓글 1000), 구매자가 확인한 거래는 삭제·상태 변경 불가, 사진 버킷은 공개

## 2026-11-15 · dugongjoon · 기능 1 이메일 인증

프롬프트:
> There're currently 6 MVPs, which one should I start first?
>
> log into my github account and work there

추가 확인:
> Not sure—include setup instructions

결과 / 메모:
- 기능 1을 먼저 진행하기로 안내한 뒤 GitHub 연결과 저장소 쓰기 권한 확인.
- BU 이메일 → 6자리 코드 → 닉네임 설정, 새로고침 후 로그인 유지, 로그아웃 구현.
- 인증/닉네임 유무에 따라 화면 이동, 코드 재발송 대기, 오류·닉네임 중복 안내 추가.
- 공유 파일 변경: `src/App.tsx`, `src/components/AppLayout.tsx`, `src/components/AuthGuard.tsx`, `src/components/SignOutButton.tsx`, `src/lib/supabase.ts`.
- 기존 DB의 BU 이메일 제한·프로필 접근 규칙 사용. `supabase/schema.sql`, `package.json`, npm 잠금 파일은 변경하지 않음.
- `docs/auth-setup.md`에 Supabase·Resend SMTP·OTP 템플릿 설정 및 실제 BU 계정 2개 테스트 절차 기록.
- 실제 Supabase 접속 정보가 없어 메일 발송·운영 DB 접근 규칙은 미검증. 다음 기능 전 실제 계정 테스트 필요.
- 검증: TypeScript·Vite 빌드, oxlint, 모의 Supabase API를 사용한 모바일 Chrome 브라우저 시나리오 10개 통과.

## 2026-11-15 · dugongjoon · 기능 1·2 범위 확정 및 물건 등록·수정·삭제

프롬프트:
> continue and again don't fix the exsiting code just execute the two scopes i mentioend

결과 / 메모:
- 범위를 BU 이메일 6자리 인증과 물건 등록·수정·삭제(사진 1~3장)로 한정.
- 기존 글 등록/수정 자리에서 폼 구현. 사진 미리보기·브라우저 JPEG 압축, 제목·달러 정수 가격·카테고리·거래 장소·설명 입력.
- `내 활동`에 본인 글 관리 컴포넌트만 연결. 소유자 검사, 삭제 확인, 저장 실패 처리, 미사용 사진 정리 추가.
- 기존 `supabase/schema.sql`은 그대로 사용. 사진 삭제에 필요한 본인 파일 SELECT 정책을 `supabase/listing-images-policy.sql`에 별도 추가.
- 추가 공유 파일: `src/components/MyListings.tsx`. `src/pages/MyActivityPage.tsx`에 이 컴포넌트 연결.
- 패키지, 기존 DB 스키마, 목록/검색, 상세/댓글, 거래 상태, 평점 기능은 변경하지 않음.
- 실제 Supabase 접속 정보가 없어 운영 데이터 쓰기·메일·RLS 검증은 하지 않음. 두 기능의 설정/실계정 테스트 방법을 docs에 기록.
- 검증: TypeScript·Vite 빌드, oxlint, 모의 API 기반 인증 10개·등록/수정/삭제 8개 브라우저 시나리오 통과. 빌드의 번들 크기 경고는 기능 범위 밖 최적화라 변경하지 않음.

## 2026-11-15 · 이동원 · 기능 5·6 거래 상태·완료 확인, 평점 (만들 수 있는 부분)

프롬프트:
> 내 부분은 5,6이야. 지금은 일단 5번 6번 만들수있는 부분들을 만들자.

결과 / 메모:
- 기능 5: 거래 상태 버튼·구매자 고르기 조각(`DealSection`), 내 활동의 "확인 대기 거래"(`DealsToConfirm`), DB 요청 함수(`src/lib/deals.ts`).
- 기능 6: 내 활동의 "평가할 거래"(`DealsToRate`, `RatingStars`), 평균 평점 표시(`RatingSummary`), DB 요청 함수(`src/lib/ratings.ts`).
- 내 활동 맨 위에 내 프로필(`MyProfileCard`: 닉네임·평점·거래 완료 횟수) 추가.
- 공유 파일 변경: `src/pages/MyActivityPage.tsx`(조각 연결), `src/components/`에 새 파일 6개. 기존 파일·패키지·DB는 건드리지 않음.
- `DealSection`은 상세 화면(기능 4)이 생기면 한 줄로 끼운다. 방법은 `docs/deals-ratings-setup.md`.
- 같은 날 `supabase/schema.sql`에 사진 읽기 규칙을 합침(`listing-images-policy.sql`과 같은 내용).
- 검증: 빌드, oxlint, 가짜 데이터(모의 API)로 폰 화면 동작 확인. 실제 Supabase 로그인 상태 테스트는 인증 메일 설정 후에 해야 함.

## 2026-11-21 · 이동원 · 다른 사람 이메일을 읽지 못하게 DB 권한 좁히기

- 요청: "(로그인한 사람이 API 로 다른 사람의 이메일을 읽을 수 있는 규칙) 이거는 고쳐야겠다."
- 결과: `schema.sql` 에서 `profiles` 읽기 권한을 이메일 칸만 빼고 주도록 변경. 화면은 `PROFILE_COLUMNS` 로 필요한 칸만 요청하고, 내 이메일은 로그인 정보에서 가져옴 (`types.ts`, `auth.tsx`, `MyProfileCard.tsx`).
- 확인: 빌드·린트 통과, 테스트용 DB 에서 10개 검사 통과. 실제 Supabase 에는 SQL 실행 필요.

## 2026-11-21 · 이동원 · PC(넓은 화면) 배치 추가

- 요청: "웹앱이여서, 포맷을 바꾸라고 하더라고. 웹에서 봤을때 적절하게. 지금은 폰화면 처럼 나와서." → "진행해"
- 결과: 화면 폭 768px 이상에서만 배치가 바뀜. 위 메뉴(`AppLayout`), 로그인 화면은 가운데 카드(`AuthLayout`), 목록은 3~4칸 격자(`ListPage`), 상세는 왼쪽 사진·오른쪽 정보 2단 + 사진 넘김 버튼(`ListingDetailPage`), 글쓰기는 가운데 폭 고정(`ListingFormPage`), 내 활동은 2칸(`MyActivityPage`). 폰 화면은 그대로.
- AGENTS.md 의 "폰 기준으로만" 규칙을 위 내용으로 변경.
- 확인: 빌드·린트, 가짜 데이터(모의 API)로 1280px 와 375px 화면 확인.

## 2026-11-21 · 이동원 · 시연용 체험 계정 버튼

- 요청: "지금은 실제로 배포할건아니여서 도메인을 안사도 돼게 할수가 있나? 첫화면을 조금 수정해서 모두 access할수있게" → "만들어줘"
- 결과: 로그인 화면 아래에 체험 계정 버튼 3개(`DemoLogin`). `VITE_DEMO_PASSWORD` 가 있을 때만 보임. 알림 메일 함수는 체험 계정 주소를 건너뜀. 설정·끄는 방법은 `docs/demo-accounts.md`.
- 확인: 빌드·린트, 가짜 서버로 버튼 표시·요청 내용·실패 안내 확인. 실제 계정으로 들어가는 것은 계정을 만든 뒤 확인해야 함.

## 2026-11-23 · 이동원 · 원화 가격 칸, 사진 5장, 댓글 자동 확인

- 요청: 회의에서 나온 수정 사항 중 글쓰기·상세 화면 묶음. "원화로도 받을수있다는것. 직접 원화금액을 적는 방식." / 사진 5장 "진행" / 새로고침해야 댓글이 보이는 문제.
- 결과: 글쓰기에 선택 입력 "원화 가격" 칸(`price_krw`), 상세 화면에 "원화로도 받아요 · ₩30,000" 표시. 사진 최대 3장 → 5장. 상세 화면을 열어 둔 동안 10초마다 댓글을 다시 가져옴(`SecretComments`, 보고 있는 탭에서만).
- DB: `schema.sql` 에 `price_krw` 칸과 사진 장수 규칙 변경. **실제 Supabase 에 SQL 실행이 필요하며, 실행한 뒤에 코드를 push 해야 한다.** (순서가 바뀌면 글 등록이 실패함)
- AGENTS.md 의 사진 장수·가격 규칙, 댓글 설명을 위 내용으로 변경.
- 확인: 빌드·린트, 테스트용 DB 에서 13개 검사 통과, 실제 화면에서 글쓰기 칸 표시와 댓글 자동 확인 동작. SQL 실행 뒤 실제 DB 에서 원화 + 사진 5장 등록, 상세 표시, 수정(원화 지우기), 삭제까지 확인.

## 2026-11-23 · 이동원 · 거래 장소에 FitRec 추가

- 요청: "위치에 Fitrec 넣을수있나?"
- 결과: 거래 장소 고정 값에 `FitRec 앞` 추가 (`constants.ts`, `schema.sql`, AGENTS.md). 실제 Supabase 에 SQL 실행 후 push 해야 함.
- 확인: 빌드·린트, 테스트용 DB 에서 예전 상태 → 새 설계도 적용 후 FitRec 앞 등록 허용·없는 장소 거부.

## 2026-11-23 · 신동준 · 홈 정렬·판매중 필터·상단 메뉴

- 요청: 최신순 / 가격 낮은순 / 가격 높은순 / 판매자 평점순, 판매중만 보기, 상단 "BU 한인 중고거래" 클릭 시 홈 이동, 로그아웃 옆 "프로필 수정" 추가.
- 작업 조건: GitHub에서 먼저 pull, 요청한 부분만 로컬 수정, 사용자가 확인한 뒤 GitHub 반영 여부 결정. Supabase SQL 직접 실행 금지.
- 시작 전 `git pull --ff-only`로 `4a4b8f7`까지 충돌 없이 반영.
- 결과: `ListPage.tsx`에 정렬 4종과 판매중 필터 추가. 검색·카테고리와 함께 주소에 조건 유지. 평점은 높은 순, 평점 없음은 뒤로, 거래완료 글은 기존대로 맨 아래.
- 상단 메뉴에서 홈 이동·프로필 수정 연결. 기존 `ProfileSetupPage.tsx`를 재사용해 현재 닉네임 표시·저장·취소 제공.
- 공유 파일 변경: `src/components/AppLayout.tsx`(상단 링크), `src/App.tsx`(프로필 수정 경로 한 줄). SQL·패키지·다른 기능 파일은 변경하지 않음.
- 확인: TypeScript·Vite 빌드·oxlint 통과. 모의 API로 정렬·필터 조합, 상세에서 복귀, 닉네임 저장·취소·오류, 첫 로그인·비로그인 보호, 320/375/768/1280px 표시 등 브라우저 검사 16개 통과. 실제 Supabase 연결 설정이 없어 실제 계정·DB 연동은 미검증.
- 로컬 확인용 예시 데이터 서버와 검증 파일은 저장소 밖 임시 폴더에만 생성.
- 로컬 확인 후 사용자 승인: "이거 그대로 main에 push해". 확인한 변경사항을 main에 반영하도록 승인받음.

## 2026-11-24 · 이동원 · 닉네임 대소문자 중복 막기

- 요청: 조언에서 나온 닉네임 중복 방지·수정 확인. `Kim` 과 `kim` 이 둘 다 만들어지는 허점을 "대소문자를 무시하고 비교"로 막기.
- 결과: `schema.sql` 의 profiles 에 `lower(btrim(nickname))` 유일 규칙 한 줄 추가. 화면 코드는 그대로(오류 문구 "이미 사용 중인 닉네임이에요"가 그대로 뜸). AGENTS.md 에 규칙 한 줄. 실제 Supabase 에 SQL 실행 필요.
- 확인: 테스트용 DB 에서 예전 상태 → 새 설계도 적용 후 kim/KIM/공백 거부, 모양 유지, 본인 대소문자 변경 허용 등 15개 통과. 실제 DB 에서 프로필 수정으로 닉네임 변경 → 저장 → 겹치는 이름 거부 → 원래대로 복구 확인.

## 2026-11-26 · 이동원 · 거래 장소 "기타" 직접 입력

- 요청: 조언에서 나온 의견. 거래 장소에서 "기타"를 고르면 장소를 직접 쓸 수 있게.
- 결과: `listings.place_detail` 칸 추가(기타일 때만, 30자 이내). 글쓰기에서 "기타"를 고르면 입력 칸이 나타나고 필수. 목록·상세에는 "기타" 대신 적은 장소 표시(`placeLabel`). 집 주소 대신 캠퍼스 공공장소를 적도록 안내 문구. 실제 Supabase 에 SQL 실행 후 push 해야 함.
- 확인: 빌드·린트, 테스트용 DB 에서 예전 상태 → 새 설계도 적용 후 13개 통과(예전 "기타" 글 유지, 고정 장소+직접 입력 거부, 31자 거부 등). 화면에서 "기타"일 때만 칸이 나타나는 것 확인.

## 2026-12-26 · 이동원 · "기능 6개만" 제한 없애기

- 요청: "기능 6개 그거 없애줘. 이제는 프로젝트 범주 밖이야"
- 결과: `AGENTS.md` 에서 "만드는 기능 6개 (이것만)" 제목을 "지금 있는 기능"으로 바꾸고, "이 흐름 외 기능은 만들지 않는다" 문장을 지움. 기능 6개의 규칙 설명은 그대로 둠. 코드 변경 없음.
- 추가 요청: "금지목록에서 빼." → `AGENTS.md` 의 "만들지 않는 기능" 목록에서 "공개 댓글"을 뺌(어드바이저 요청: 비밀댓글/일반댓글 선택). 지금 댓글 규칙(전부 비밀댓글)은 기능을 만들 때 고친다.

## 2026-12-26 · 이동원 · 관심(하트) 기능

- 요청: "구매자가 여러 물건들을 즐겨찾기처럼 눌러놓을 수 있잖아" → 이름은 "관심"으로. "이거는 기능 넣어줘"
- 결과: 새 테이블 `favorites`(5번째 표) + 접근 규칙(본인 것만 읽기·추가·취소, 내 글에는 못 누름). 상세 화면에 하트 버튼(`FavoriteButton`), 내 활동에 "관심 목록"(`MyFavoriteListings`)과 한눈에 보기 칸 1개 추가(4칸 → 5칸). `AGENTS.md` 에 기능 7·표·규칙 반영. 실제 Supabase 에 SQL 실행 필요.
- 확인: TypeScript·Vite 빌드, oxlint 통과. SQL 실행 후 실제 DB 에서 체험구매자A 로 확인: 남의 글에서 하트 담기 → 새로고침 유지 → 내 활동 관심 목록·숫자 반영 → 취소, 내 글에는 버튼 없음, DB 가 내 글 관심·남의 이름으로 담기를 거부(42501). 폰 너비 320·375px 에서 한눈에 보기 5칸 넘침 없음. 계정 2개로 번갈아 보는 확인과 글 삭제 시 관심이 함께 지워지는지는 미확인.

## 2026-12-26 · 이동원 · 가격 제안 표시(네고)

- 요청: "네고 표시 기능 안넣었어?" (아이디어 대화에서 넣기로 정한 기능)
- 결과: `listings.negotiable` 칸 추가(기본 꺼짐, 무료 나눔에는 켤 수 없음). 글 등록·수정에 "가격 제안 받아요" 체크(가격이 0이면 숨김), 목록에 "제안 가능", 상세에 "가격 제안 가능" 표시. `AGENTS.md` 에 기능 8·칸 반영. 실제 Supabase 에 SQL 실행 필요 — 실행 전에 이 코드를 배포하면 글 저장이 실패한다.
- 확인: 빌드·린트 통과. 로컬 화면에서 체크 칸이 가격 0일 때 숨고 다시 나타나는 것, 칸이 없는 지금 DB 에서도 목록이 뜨는 것 확인. 저장과 표시는 SQL 실행 전이라 미확인.
