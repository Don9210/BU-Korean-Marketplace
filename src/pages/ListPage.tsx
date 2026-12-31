import { useEffect, useState, type FormEvent } from 'react'
import ListingThumb from '../components/ListingThumb'
import { Link, useSearchParams } from 'react-router-dom'
import Button from '../components/Button'
import {
  CATEGORIES, STATUS_LABELS, formatPrice, placeLabel, type Category, type ListingStatus,
} from '../lib/constants'
import { availableFromLabel, publishedTime } from '../lib/listings'
import { supabase } from '../lib/supabase'
import type { Listing, Profile } from '../lib/types'

/** 목록의 글 한 줄. 판매자의 닉네임과 평점도 같이 받아 온다. */
type ListedItem = Listing & { seller: Pick<Profile, 'nickname' | 'rating_avg'> | null }

// 화면 4 · 목록(홈) — 기능 3
// 검색어·카테고리·정렬·판매중 필터·가격 제안 필터는 주소창(예: /?q=책상&category=가구&sort=price&available=1&nego=1)에 저장한다.
// 그래서 상세 화면에 갔다가 뒤로 와도 고른 조건이 그대로 남는다.

type SortOption = 'latest' | 'price' | 'price-desc' | 'rating'

const SORT_LABELS: Record<SortOption, string> = {
  latest: '최신순',
  price: '가격 낮은순',
  'price-desc': '가격 높은순',
  rating: '판매자 평점순',
}

const STATUS_BADGE: Record<ListingStatus, string> = {
  available: 'bg-red-50 text-brand',
  reserved: 'bg-green-50 text-green-700',
  completed: 'bg-gray-200 text-gray-600',
}

const LOAD_ERROR = '물건 목록을 불러오지 못했어요. 다시 시도해 주세요.'

/** 검색어 속 %, _ 는 DB 검색(ilike)에서 "아무 글자"라는 특수 기호라서, 글자 그대로 찾도록 \ 를 붙인다. */
function escapeLike(text: string) {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/** 조건에 맞는 글을 DB 에서 가져온다. 누가 볼 수 있는지는 DB 접근 규칙(RLS)이 검사한다. */
async function loadListings(category: Category | null, keyword: string, sort: SortOption, availableOnly: boolean, negotiableOnly: boolean) {
  let query = supabase.from('listings').select('*, seller:profiles!seller_id(nickname, rating_avg)')
  if (category) query = query.eq('category', category)
  if (keyword) query = query.ilike('title', `%${escapeLike(keyword)}%`) // 제목에 검색어가 들어간 글
  if (availableOnly) query = query.eq('status', 'available')
  // 가격 제안을 받는 글만. 무료 나눔은 제안할 가격이 없으므로 뺀다(목록의 "제안 가능" 표시와 같은 기준).
  if (negotiableOnly) query = query.eq('negotiable', true).gt('price', 0)
  if (sort === 'price' || sort === 'price-desc') {
    query = query.order('price', { ascending: sort === 'price' })
  } else if (sort === 'rating') {
    // 판매자의 평균 평점이 높은 글부터. 아직 평점이 없는 판매자는 뒤에 둔다.
    query = query.order('seller(rating_avg)', { ascending: false, nullsFirst: false })
  }
  query = query.order('created_at', { ascending: false })

  const { data, error } = await query
  if (error) throw error
  // 판매자가 숨긴 글과 신고로 내려간 글은 홈 목록에 내보내지 않는다. (DB 에 숨기기 칸이 아직 없으면 전부 보인다)
  // 신고로 내려간 글은 DB 가 다른 사람에게 주지 않지만, 판매자 본인에게는 오므로 여기서 한 번 더 거른다.
  const rows = (data as ListedItem[]).filter((listing) => !listing.hidden && !listing.reported)
  // 최신순은 공개 시각 기준이다. 끌어올린 글이 맨 위로 온다.
  if (sort === 'latest') rows.sort((a, b) => publishedTime(b) - publishedTime(a))
  // DB 정렬로는 "거래완료만 맨 아래"를 할 수 없어서(상태가 알파벳 순서로 정렬됨) 여기서 나눈다.
  // 나눠도 각 묶음 안의 순서(최신순 / 가격순 / 평점순)는 그대로 유지된다.
  return [
    ...rows.filter((listing) => listing.status !== 'completed'),
    ...rows.filter((listing) => listing.status === 'completed'),
  ]
}

export default function ListPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const q = (searchParams.get('q') ?? '').trim()
  const categoryParam = searchParams.get('category') ?? ''
  const category = (CATEGORIES as readonly string[]).includes(categoryParam) ? categoryParam as Category : null
  const sortParam = searchParams.get('sort')
  const sort: SortOption = sortParam === 'price' || sortParam === 'price-desc' || sortParam === 'rating' ? sortParam : 'latest'
  const availableOnly = searchParams.get('available') === '1'
  const negotiableOnly = searchParams.get('nego') === '1'
  const [retry, setRetry] = useState(0)

  // 마지막으로 받은 결과. key 는 "어떤 조건으로 받은 결과인지"를 적어 둔 것이다.
  // 조건이 바뀌면 key 가 달라지므로 새 결과가 올 때까지 자동으로 "불러오는 중"이 된다.
  const requestKey = `${category ?? ''}|${q}|${sort}|${availableOnly}|${negotiableOnly}|${retry}`
  const [result, setResult] = useState<{ key: string; listings: ListedItem[]; error: string } | null>(null)
  const loading = result?.key !== requestKey
  const listings = result?.listings ?? []
  const error = loading ? '' : result?.error ?? ''

  useEffect(() => {
    let active = true // 화면을 떠났거나 조건이 바뀌었으면 늦게 온 결과는 버린다.
    void loadListings(category, q, sort, availableOnly, negotiableOnly)
      .then((rows) => { if (active) setResult({ key: requestKey, listings: rows, error: '' }) })
      .catch(() => { if (active) setResult({ key: requestKey, listings: [], error: LOAD_ERROR }) })
    return () => { active = false }
  }, [category, q, sort, availableOnly, negotiableOnly, requestKey])

  /** 주소창의 조건 하나를 바꾼다. 빈 값이면 지운다. (뒤로 가기 기록은 쌓지 않는다) */
  function updateParam(name: 'q' | 'category' | 'sort' | 'available' | 'nego', value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (value) next.set(name, value)
      else next.delete(name)
      return next
    }, { replace: true })
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const keyword = String(new FormData(event.currentTarget).get('q') ?? '').trim()
    updateParam('q', keyword)
  }

  return (
    <section className="p-4 md:p-6">
      <h1 className="sr-only">물건 목록</h1>

      {/* 검색: 입력 후 검색 버튼(또는 키보드의 검색 키)을 누르면 적용 */}
      <form role="search" onSubmit={handleSearch} className="flex gap-2 md:max-w-xl">
        <label htmlFor="listing-search" className="sr-only">물건 이름 검색</label>
        <input
          id="listing-search"
          key={q} // 검색어가 바뀌면(뒤로 가기 포함) 입력칸을 그 값으로 다시 채운다
          name="q"
          type="search"
          enterKeyHint="search"
          defaultValue={q}
          maxLength={60}
          placeholder="물건 이름으로 검색"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-3 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        />
        <button type="submit" className="shrink-0 rounded-lg bg-brand px-4 text-sm font-semibold text-white active:bg-brand-dark">
          검색
        </button>
      </form>

      {/* 카테고리 필터: 폰에서는 옆으로 밀어서 더 보고, 넓은 화면에서는 여러 줄로 다 보인다 */}
      <div role="group" aria-label="카테고리" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {[null, ...CATEGORIES].map((value) => {
          const selected = category === value
          return (
            <button
              key={value ?? '전체'}
              type="button"
              aria-pressed={selected}
              onClick={() => updateParam('category', value ?? '')}
              className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-medium ${
                selected ? 'border-brand bg-brand text-white' : 'border-gray-300 bg-white text-gray-700'
              }`}
            >
              {value ?? '전체'}
            </button>
          )
        })}
      </div>

      {/* 판매중 필터 + 가격 제안 필터 + 정렬. 좁은 폰에서는 정렬이 아랫줄로 내려간다 */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <div className="flex flex-wrap items-center gap-x-3">
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(event) => updateParam('available', event.target.checked ? '1' : '')}
              className="h-4 w-4 accent-brand"
            />
            판매중만 보기
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={negotiableOnly}
              onChange={(event) => updateParam('nego', event.target.checked ? '1' : '')}
              className="h-4 w-4 accent-brand"
            />
            제안 가능만
          </label>
        </div>
        <label htmlFor="listing-sort" className="sr-only">정렬</label>
        <select
          id="listing-sort"
          value={sort}
          onChange={(event) => updateParam('sort', event.target.value === 'latest' ? '' : event.target.value)}
          className="ml-auto min-h-11 rounded-lg border border-gray-300 bg-white px-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
        >
          {(['latest', 'price', 'price-desc', 'rating'] as const).map((option) => (
            <option key={option} value={option}>{SORT_LABELS[option]}</option>
          ))}
        </select>
      </div>
      <p className="mt-2 text-[13px] text-gray-500" aria-live="polite">
        {loading ? '불러오는 중…' : `물건 ${listings.length}개`}
      </p>

      {q && (
        <p className="mt-1 text-sm text-gray-700">
          ‘{q}’ 검색 결과{' '}
          <button type="button" onClick={() => updateParam('q', '')} className="min-h-10 px-1 text-brand underline">
            검색어 지우기
          </button>
        </p>
      )}

      {/* 목록 본문: 처음 불러오는 중 → 오류 → 결과 없음 → 카드 목록 순서로 확인 */}
      {!result ? (
        <p role="status" className="py-10 text-center text-sm text-gray-600">물건을 불러오고 있어요…</p>
      ) : error ? (
        <div className="mt-6 space-y-3">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <Button onClick={() => setRetry((count) => count + 1)}>다시 시도</Button>
        </div>
      ) : !loading && listings.length === 0 ? (
        q || category || availableOnly || negotiableOnly ? (
          <div className="py-10 text-center">
            <p className="text-sm text-gray-600">조건에 맞는 물건이 없어요.</p>
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="mt-2 min-h-11 px-2 text-sm font-semibold text-brand underline"
            >
              검색·필터 초기화
            </button>
          </div>
        ) : (
          <div className="py-10 text-center">
            <p className="text-sm text-gray-600">아직 올라온 물건이 없어요.</p>
            <Link to="/listings/new" className="mt-2 inline-block py-3 text-sm font-semibold text-brand underline">
              첫 물건 등록하기
            </Link>
          </div>
        )
      ) : (
        <ul aria-busy={loading} className={`mt-2 divide-y divide-gray-100 md:mt-4 md:grid md:grid-cols-3 md:gap-x-5 md:gap-y-8 md:divide-y-0 lg:grid-cols-4 ${loading ? 'opacity-50' : ''}`}>
          {listings.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
        </ul>
      )}
    </section>
  )
}

/**
 * 물건 카드 한 장: 대표 사진(첫 장) · 제목 · 카테고리 · 장소 · 상태 · 가격 · 판매자(닉네임, 평점). 누르면 상세 화면.
 * 폰에서는 사진이 왼쪽인 한 줄, 넓은 화면에서는 사진이 위인 카드(격자).
 */
function ListingCard({ listing }: { listing: ListedItem }) {
  const { seller } = listing
  const done = listing.status === 'completed' // 거래완료 글은 회색으로 보여 준다
  const availableFrom = done ? null : availableFromLabel(listing) // 아직 오지 않은 거래 가능 날짜

  return (
    <li>
      <Link to={`/listings/${listing.id}`} className={`flex gap-3 py-4 active:bg-gray-50 md:flex-col md:gap-2 md:py-0 ${done ? 'opacity-60' : ''}`}>
        <ListingThumb
          url={listing.image_urls[0]}
          lazy
          className={`h-24 w-24 shrink-0 rounded-xl border border-gray-100 bg-gray-100 object-cover md:aspect-square md:h-auto md:w-full ${done ? 'grayscale' : ''}`}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-gray-900">{listing.title}</p>
          <p className="mt-1 truncate text-[13px] text-gray-500">{listing.category} · {placeLabel(listing)}</p>
          <div className="mt-2 flex items-center gap-2">
            <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[listing.status]}`}>
              {STATUS_LABELS[listing.status]}
            </span>
            <span className="truncate text-base font-bold text-gray-900">{formatPrice(listing.price)}</span>
            {Boolean(listing.negotiable) && listing.price > 0 && (
              <span className="shrink-0 text-xs text-gray-500">제안 가능</span>
            )}
          </div>
          {availableFrom && <p className="mt-1 truncate text-xs font-semibold text-blue-700">{availableFrom}부터 거래 가능</p>}
          {/* 판매자: 닉네임이 길면 닉네임만 줄이고 평점은 항상 보인다. 평가가 없으면 닉네임만 */}
          {seller?.nickname && (
            <p className="mt-1 flex text-xs text-gray-500">
              <span className="sr-only">판매자 </span>
              <span className="truncate">{seller.nickname}</span>
              {seller.rating_avg !== null && (
                <span className="shrink-0">
                  <span aria-hidden="true">&nbsp;· <span className="text-amber-500">★</span> {Number(seller.rating_avg).toFixed(1)}</span>
                  <span className="sr-only">, 평점 5점 만점에 {Number(seller.rating_avg).toFixed(1)}점</span>
                </span>
              )}
            </p>
          )}
        </div>
      </Link>
    </li>
  )
}
