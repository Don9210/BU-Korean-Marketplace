# 기능 3·4 · 목록, 상세 페이지 + 댓글(비밀·공개), 댓글 알림 메일

> 2026-12-28 에 지금 코드에 맞게 고쳤습니다. 기능 규칙의 원본은 `AGENTS.md` 입니다.

DB 는 `supabase/schema.sql` 을 씁니다. 댓글의 공개/비밀은 `comments.is_secret` 칸으로 나눕니다.

| 만든 것 | 파일 |
|---|---|
| 목록 & 검색/필터 (기능 3) | `src/pages/ListPage.tsx` |
| 상세 페이지 | `src/pages/ListingDetailPage.tsx` |
| 댓글(비밀·공개) | `src/components/SecretComments.tsx`, `src/lib/comments.ts` |
| 내 활동 · 내가 댓글 단 글 | `src/components/MyCommentedListings.tsx` (`MyActivityPage.tsx` 에 한 줄 연결) |
| 댓글 알림 메일 | `supabase/functions/comment-notify/index.ts` |

상세 페이지에는 기능 5 의 `DealSection`(거래 상태 버튼)과 기능 6 의 `RatingSummary`(평점)가 들어 있습니다.

## 댓글 동작

- 누가 어떤 댓글을 볼 수 있는지는 DB 접근 규칙(RLS, `schema.sql` 5-3)이 정합니다. 화면은 "이 글의 댓글 전부"만 요청합니다.
- 판매자: 구매 희망자별 대화가 모두 보이고 각 대화에 답글을 답니다. 자기 글에는 새 댓글 칸이 없습니다.
- 댓글은 두 가지입니다. **비밀댓글**은 판매자와 그 댓글 작성자만 보고, **공개 댓글**은 로그인한 모두가 봅니다. 새 댓글을 쓸 때 고르고(처음 골라져 있는 쪽은 비밀), 올린 뒤에는 바꿀 수 없습니다. 답글은 원 댓글을 따라갑니다.
- 그 밖의 사람: 내 비밀 대화와 모든 공개 댓글이 보입니다. 비밀 대화가 없으면 새 댓글 칸에서 비밀/공개를 고르고(비밀 안내: "댓글은 판매자와 나만 볼 수 있어요"), 이미 있으면 그 대화에는 답글 칸이, 새 댓글 칸에는 공개 댓글만 남습니다. 한 사람의 비밀 대화는 글마다 하나입니다.
- 공개 댓글에도 답글은 판매자와 그 댓글 작성자만 답니다.
- 답글은 항상 원 댓글에 답니다(1단계 답글). 거래완료 글에는 새 댓글을 달 수 없고, 기존 대화는 이어 갈 수 있습니다.
- 실시간 채팅은 아닙니다. 상세 화면을 열어 둔 동안 10초마다(그리고 다른 탭에서 돌아왔을 때) 새 댓글을 자동으로 다시 가져오고, "새 댓글 확인" 버튼으로도 가져옵니다. 화면을 닫은 사람에게는 알림 메일이 알려 줍니다.
- 남이 쓴 댓글 아래에는 "신고"가 있습니다(기능 10).

## 댓글 알림 메일 설정 (Supabase 대시보드 권한이 있는 사람)

흐름: `comments` INSERT → Database Webhook → Edge Function `comment-notify` → Resend.
받는 사람: 새 댓글 → 판매자 / 판매자의 답글 → 원 댓글 쓴 사람 / 원 댓글 쓴 사람의 답글 → 판매자.
메일에는 글 제목과 링크만 넣고 댓글 내용은 넣지 않습니다.
판매자에게는 "회원님의 글 '{제목}'에 새 댓글이 달렸습니다", 구매 희망자에게는 "회원님이 댓글을 단 글 '{제목}'에 새 답글이 달렸습니다"를 보냅니다.

1. **Resend**: 발신 도메인을 인증하고 API 키를 만듭니다.
   도메인 인증 전(`onboarding@resend.dev`)에는 Resend 계정 주인 주소로만 보내져서, 다른 BU 계정 테스트가 안 됩니다.
2. **함수 배포**: Edge Functions → Deploy a new function → Via Editor → 이름 `comment-notify` →
   `supabase/functions/comment-notify/index.ts` 내용을 붙여 넣고 Deploy.
   (CLI 를 쓰면 `supabase functions deploy comment-notify --no-verify-jwt`)
3. **JWT 검사 끄기**: Edge Functions → `comment-notify` → Settings → "Enforce JWT Verification" 끄기.
   대신 함수가 웹훅 비밀 값(`x-webhook-secret`)을 직접 검사하므로, 비밀 값이 없는 요청은 메일을 보내지 못합니다.
4. **비밀 값(Secrets)**: Edge Functions → Secrets 에 추가합니다. 프론트 `.env` 에는 넣지 않습니다.

   | 이름 | 값 |
   |---|---|
   | `RESEND_API_KEY` | Resend API 키 (`re_…`) |
   | `NOTIFY_FROM` | `BU 한인 중고거래 <noreply@인증한도메인>` |
   | `COMMENT_WEBHOOK_SECRET` | 길고 무작위인 문자열 (5번에서 같은 값 사용) |
   | `APP_URL` | (선택) `https://bu-korean-marketplace.vercel.app` |

   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` 는 Supabase 가 자동으로 넣어 줍니다.
   만약 `SUPABASE_SERVICE_ROLE_KEY` 가 없다는 오류가 나면 secret 키를 `SERVICE_ROLE_KEY` 이름으로 추가합니다.
5. **웹훅**: Integrations → Webhooks → Create a new hook (예전 대시보드에서는 Database → Webhooks)
   - Table: `public` `comments`, Events: **Insert**
   - Type: Supabase Edge Functions → `comment-notify`, Method: POST
   - HTTP Headers: `x-webhook-secret` = 4번의 `COMMENT_WEBHOOK_SECRET` 값
6. **확인**: 실제 BU 계정 2개로 댓글을 하나 달고 메일이 오는지 봅니다. 오지 않으면 Edge Functions → `comment-notify` 의
   Invocations 에서 응답 코드를 봅니다. 200 은 처리됨(`{"sent":true}` 또는 건너뜀), 401 은 5번 헤더 값이 다름, 500 은 4번 비밀 값이 빠졌거나 DB 읽기 실패, 502 는 Resend 발송 실패입니다.
   Logs 에는 실패했을 때의 이유(`비밀 값이 빠졌어요`, `Resend 발송 실패`, `DB 읽기 실패`)만 남습니다. 성공은 Logs 에 따로 적히지 않습니다.

## 실제 BU 계정 테스트 (A = 판매자, B·C = 구매 희망자)

로그인(기능 1)과 메일 설정이 끝난 뒤 진행합니다. A 는 일반 창, B·C 는 시크릿 창이나 다른 브라우저.

| 절차 | 기대 결과 |
|---|---|
| A 가 글 3개 등록 (카테고리·가격 다르게, 하나는 0원) | 홈에 최신순. 0원은 "무료 나눔" |
| 카테고리 / 제목 검색 / 가격 낮은 순 / 카드 → 뒤로 가기 | 조건대로 바뀌고, 뒤로 와도 조건 유지 |
| B 가 A 의 글 상세에서 댓글 | B 에게 내 대화가 생김. **A 에게 알림 메일** |
| A 가 상세에서 "B 님과의 대화"에 답글 | **B 에게 알림 메일** |
| B 가 같은 대화에 다시 답글 | **A 에게 알림 메일** |
| C 가 같은 글 상세를 봄 | B 의 비밀 대화가 보이지 않음. C 는 새 댓글 칸이 보임 |
| C 가 **공개**를 골라 댓글 | A, B 모두에게 보임(10초 안에 자동으로 나타남). **A 에게 알림 메일** |
| B 가 새 댓글 칸을 봄 | 비밀 대화가 이미 있으므로 공개 댓글만 쓸 수 있음 |
| A 가 상세를 봄 | B 의 비밀 대화와 C 의 공개 댓글 모두 보임. 새 댓글 칸 없음 |
| A 가 거래완료 → 구매자 고르기 (기능 5) | B, C 가 후보로 나옴 |
| B 의 내 활동 | "내가 댓글 단 글"에 A 의 글. B 자신의 글은 나오지 않음 |
| 받은 메일 | 글 제목 + 링크만. 댓글 내용 없음 |

화면 확인과 별도로, C 의 실제 로그인 토큰으로 `comments` 를 직접 요청해 B 의 비밀댓글이 오지 않는지도 확인합니다(공개 댓글은 오는 것이 맞습니다).
SQL Editor 의 관리자 권한은 RLS 를 우회하므로 이 테스트를 대신할 수 없습니다.

## 확인한 것과 못 한 것 (처음 만들 때의 기록, 2026-11)

- 확인: TypeScript·Vite 빌드, oxlint. 모의 API 로 목록 18개 시나리오, 상세·비밀댓글·내 활동 36개 시나리오
  (판매자·대화 중인 구매 희망자·처음 보는 사람 등 4명 시점, RLS 흉내). Edge Function 은 Deno 타입 검사와
  17개 시나리오(받는 사람 규칙, 비밀 값 검사, 실패 처리, 메일에 댓글 내용 없음, 제목 HTML 처리).
- 못 함(당시): 실제 Supabase·Resend 연결. 공개 댓글과 10초 자동 확인은 이 기록보다 나중(2026-12-26)에 추가했습니다.

## 참고 (11-21 반영됨)

`profiles` 의 `email` 칸은 이제 로그인한 사람도 API 로 읽을 수 없습니다. (`schema.sql` 의 grant)
알림 메일은 서버(service role)가 이메일을 읽으므로 영향이 없습니다.
화면에서 `profiles` 를 읽을 때는 `select('*')` 대신 `PROFILE_COLUMNS`(`src/lib/types.ts`)를 씁니다.
