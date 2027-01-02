import type { Category, ListingStatus, Place } from './constants'

// DB 테이블 7개의 한 줄(행) 모양. supabase/schema.sql 과 똑같이 맞춘다.

/** 화면이 읽을 수 있는 profiles 칸. 이메일(email) 칸은 DB 가 막아 두어서 '*' 로 요청하면 실패한다. */
export const PROFILE_COLUMNS = 'id, nickname, rating_avg, rating_count, completed_count, created_at, avatar_url, avatar_color'

export interface Profile {
  id: string
  nickname: string | null // 첫 로그인 직후에는 아직 없다
  rating_avg: number | null // 평점이 없으면 null → "아직 평가 없음"
  rating_count: number
  completed_count: number
  created_at: string
  avatar_url: string | null // 프로필 사진 주소. 없으면 닉네임 첫 글자 동그라미
  avatar_color: number | null // 동그라미 색 번호 1~8. 없으면 사용자 id 로 자동으로 정한다
}

export interface Listing {
  id: string
  seller_id: string
  title: string
  price: number // 달러 정수. 0 = 무료 나눔
  price_krw: number | null // 선택. "원화로도 받아요" 금액(원). 없으면 null
  negotiable: boolean // "가격 제안 받아요" 표시. 무료 나눔에는 항상 false
  category: Category
  place: Place
  place_detail: string | null // 장소가 '기타'일 때 직접 적은 곳. 없으면 null
  description: string
  image_urls: string[]
  status: ListingStatus
  buyer_id: string | null
  seller_completed_at: string | null
  buyer_confirmed_at: string | null
  reported: boolean // 신고가 3건 쌓여 내려간 글. 판매자와 구매자만 볼 수 있다
  hidden: boolean // 판매자가 숨긴 글. 홈 목록에만 안 나온다
  published_at: string // 목록에 올라온 시각. 끌어올리면 지금으로 바뀐다
  available_from?: string | null // 거래 가능 날짜 'YYYY-MM-DD'(보스턴 날짜). 없으면 지금 바로 거래 가능
  created_at: string
}

export interface Comment {
  id: string
  listing_id: string
  author_id: string
  parent_id: string | null // null 이면 댓글, 값이 있으면 그 댓글의 답글
  body: string
  is_secret: boolean // true = 비밀댓글, false = 공개 댓글. 답글은 원 댓글을 따라간다
  created_at: string
}

export interface Rating {
  id: string
  listing_id: string
  rater_id: string // 평가한 사람
  ratee_id: string // 평가받은 사람
  score: number // 1~5
  created_at: string
}

export interface Favorite {
  user_id: string // 관심에 담은 사람
  listing_id: string
  created_at: string
}
