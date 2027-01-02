import { useEffect, useRef, useState, type ReactNode, type UIEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/Avatar'
import Button from '../components/Button'
import DealSection from '../components/DealSection'
import FavoriteButton from '../components/FavoriteButton'
import RatingSummary from '../components/RatingSummary'
import ReportButton from '../components/ReportButton'
import SecretComments from '../components/SecretComments'
import UserReportButton from '../components/UserReportButton'
import { useAuth } from '../lib/auth-context'
import { STATUS_LABELS, formatKrw, formatPrice, placeLabel, type ListingStatus } from '../lib/constants'
import { BUMP_INTERVAL_DAYS, availableFromLabel, bumpListing, formatDateTime, nextBumpTime, setListingHidden } from '../lib/listings'
import { loadReportedUserIds } from '../lib/reports'
import { supabase } from '../lib/supabase'
import type { Listing, Profile } from '../lib/types'

// 화면 6 · 상세(+비밀댓글) — 기능 4
// 거래 상태 버튼은 기능 5 의 DealSection, 평점 한 줄은 기능 6 의 RatingSummary 를 가져다 쓴다.

type Seller = Pick<Profile, 'id' | 'nickname' | 'rating_avg' | 'rating_count' | 'completed_count' | 'avatar_url' | 'avatar_color'>

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const STATUS_BADGE: Record<ListingStatus, string> = {
  available: 'bg-red-50 text-brand',
  reserved: 'bg-green-50 text-green-700',
  completed: 'bg-gray-200 text-gray-600',
}

/** 글과 판매자 정보를 불러온다. 글이 없거나 주소가 글 id 모양이 아니면 null. */
async function loadDetail(id: string): Promise<{ listing: Listing; seller: Seller | null } | null> {
  if (!UUID_PATTERN.test(id)) return null
  const { data, error } = await supabase.from('listings').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) return null
  const listing = data as Listing
  const { data: sellerRow, error: sellerError } = await supabase.from('profiles')
    .select('id, nickname, rating_avg, rating_count, completed_count, avatar_url, avatar_color')
    .eq('id', listing.seller_id).maybeSingle()
  if (sellerError) throw sellerError
  return { listing, seller: sellerRow as Seller | null }
}

export default function ListingDetailPage() {
  const { id } = useParams()
  const { session } = useAuth()
  if (!id || !session) return null
  // 다른 글로 이동하면 이전 글의 정보가 남지 않도록 처음부터 다시 그린다.
  return <ListingDetail key={id} id={id} userId={session.user.id} />
}

function ListingDetail({ id, userId }: { id: string; userId: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [listing, setListing] = useState<Listing | null>(null)
  // DealSection 이 돌려주는 새 글 정보에는 판매자 정보가 없어서, 판매자는 따로 보관한다.
  const [seller, setSeller] = useState<Seller | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [retry, setRetry] = useState(0)
  // 내가 이미 신고한 계정들. 판매자 정보와 댓글의 "이 사용자 신고"가 함께 쓴다. null = 불러오지 못함 → 버튼을 숨긴다
  const [reportedUsers, setReportedUsers] = useState<Set<string> | null>(null)
  const markUserReported = (targetId: string) => setReportedUsers((current) => new Set(current ?? []).add(targetId))

  useEffect(() => {
    let active = true
    void loadReportedUserIds(userId).then((ids) => {
      if (active) setReportedUsers(ids)
    }).catch(() => { /* 신고 버튼만 숨긴다. 글 보기에는 지장이 없다. */ })
    return () => { active = false }
  }, [userId])

  useEffect(() => {
    let active = true
    void loadDetail(id).then((result) => {
      if (!active) return
      if (!result) {
        setState('missing')
        return
      }
      setListing(result.listing)
      setSeller(result.seller)
      setState('ready')
    }).catch(() => {
      if (active) setState('error')
    })
    return () => { active = false }
  }, [id, retry])

  /** 앱 안에서 들어왔으면 뒤로 가기(목록의 검색 조건 유지), 주소로 바로 들어왔으면 홈으로 */
  function goBack() {
    if (location.key !== 'default') navigate(-1)
    else navigate('/')
  }

  if (state === 'loading') {
    return <p role="status" className="p-4 text-sm text-gray-600">글을 불러오고 있어요…</p>
  }
  if (state === 'error') {
    return (
      <section className="space-y-4 p-4">
        <p role="alert" className="text-sm text-red-700">글을 불러오지 못했어요. 다시 시도해 주세요.</p>
        <Button onClick={() => { setState('loading'); setRetry((count) => count + 1) }}>다시 시도</Button>
        <Link to="/" className="block py-3 text-sm text-gray-600 underline">목록으로</Link>
      </section>
    )
  }
  if (state === 'missing' || !listing) {
    return (
      <section className="space-y-2 p-4">
        <p className="text-base font-semibold">글이 없거나 삭제됐어요.</p>
        <Link to="/" className="inline-block py-3 text-sm font-semibold text-brand underline">목록으로</Link>
      </section>
    )
  }

  const isSeller = userId === listing.seller_id
  const completed = listing.status === 'completed'
  const availableFrom = completed ? null : availableFromLabel(listing) // 아직 오지 않은 거래 가능 날짜

  return (
    <article>
      <div className="px-4 py-1 md:px-6 md:py-2">
        <button type="button" onClick={goBack} className="min-h-10 pr-2 text-sm text-gray-600">← 목록</button>
      </div>

      {/* 넓은 화면에서는 왼쪽에 사진, 오른쪽에 정보·댓글을 나란히 둔다 */}
      <div className="md:grid md:grid-cols-2 md:items-start md:gap-6 md:px-6">
        <div className="md:sticky md:top-20 md:overflow-hidden md:rounded-xl">
          <PhotoSlider urls={listing.image_urls} title={listing.title} grayscale={completed} />
        </div>

        <div className="min-w-0">
          <section className="p-4 md:pt-0">
            {listing.reported && isSeller && (
              <p role="status" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                신고가 여러 건 들어와 글이 내려갔어요. 다른 사람에게 보이지 않고, 운영자가 확인하고 있어요.
              </p>
            )}
            {availableFrom && (
              <p role="status" className="mb-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
                <span className="font-semibold">{availableFrom}부터 거래 가능</span>한 물건이에요. {isSeller ? '날짜는 “글 수정·삭제”에서 바꿀 수 있어요.' : '그 전에 댓글로 미리 약속을 잡을 수 있어요.'}
              </p>
            )}
            {Boolean(listing.hidden) && (
              <p role="status" className="mb-3 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">
                {isSeller ? '숨긴 글이에요. 홈 목록에 보이지 않아요. 이미 댓글을 단 사람, 거래 중인 구매자, 관심에 담은 사람은 여전히 볼 수 있어요.' : '판매자가 숨긴 글이에요.'}
              </p>
            )}
            <div className="flex items-center gap-2">
              <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[listing.status]}`}>
                {STATUS_LABELS[listing.status]}
              </span>
              <span className="text-xs text-gray-500">
                {listing.category} · {new Date(listing.created_at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} 등록
              </span>
            </div>
            <h1 className="mt-2 break-words font-sans text-2xl font-bold tracking-tight text-gray-900">{listing.title}</h1>
            <div className="mt-1 flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xl font-extrabold text-gray-900">{formatPrice(listing.price)}</p>
                {/* DB 에 칸이 아직 없을 때(값 없음)도 안전하게 넘어간다 */}
                {Boolean(listing.negotiable) && listing.price > 0 && (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-xs font-semibold text-amber-800">가격 제안 가능</span>
                )}
              </div>
              {/* 관심(하트): 내 글에는 보이지 않는다 */}
              {!isSeller && <FavoriteButton listingId={listing.id} userId={userId} />}
            </div>
            {/* DB 에 원화 칸이 아직 없을 때(값 없음)도 안전하게 넘어간다 */}
            {Boolean(listing.price_krw) && listing.price_krw !== null && (
              <p className="mt-1 text-sm text-gray-700">원화로도 받아요 · <span className="font-semibold">{formatKrw(listing.price_krw)}</span></p>
            )}
            <p className="mt-2 text-sm text-gray-700">📍 거래 장소: {placeLabel(listing)}</p>
            {listing.description ? (
              <p className="mt-4 whitespace-pre-wrap break-words text-base leading-relaxed text-gray-800">{listing.description}</p>
            ) : (
              <p className="mt-4 text-sm text-gray-400">설명이 없어요.</p>
            )}
            {isSeller && (
              <Link
                to={`/listings/${listing.id}/edit`}
                className="mt-4 block rounded-lg border border-gray-300 px-4 py-3 text-center text-base font-semibold text-gray-800 active:bg-gray-100"
              >
                글 수정·삭제
              </Link>
            )}
            {isSeller && <BumpButton listing={listing} userId={userId} onChanged={setListing} />}
            {isSeller && <HideToggle listing={listing} userId={userId} onChanged={setListing} />}
          </section>

          <SellerCard seller={seller} isMe={isSeller}>
            <UserReportButton targetId={listing.seller_id} userId={userId} reportedUsers={reportedUsers} onReported={markUserReported} />
          </SellerCard>

          {/* 기능 5: 판매자에게는 상태 버튼, 선택된 구매자에게는 거래 확인 버튼. 그 밖의 사람에게는 안 보인다. */}
          <DealSection listing={listing} onChanged={setListing} />

          <SecretComments listing={listing} userId={userId} reportedUsers={reportedUsers} onUserReported={markUserReported} />

          {/* 신고: 내 글에는 보이지 않는다 */}
          {!isSeller && <ReportButton listingId={listing.id} userId={userId} />}
        </div>
      </div>
    </article>
  )
}

/** 판매자용: 끌어올리기. 판매중인 글을 3일에 한 번 목록 맨 위로 올린다. */
function BumpButton({ listing, userId, onChanged }: { listing: Listing; userId: string; onChanged: (listing: Listing) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  // 화면을 연 시각. 이 시각을 기준으로 지금 끌어올릴 수 있는지 본다 (최종 검사는 DB 가 한다)
  const [openedAt] = useState(() => Date.now())

  // DB 에 공개 시각 칸이 아직 없거나 판매중이 아니면 버튼을 두지 않는다
  if (!listing.published_at || listing.status !== 'available') return null
  const next = nextBumpTime(listing)
  const ready = next <= openedAt

  async function bump() {
    if (busy || !ready) return
    setBusy(true)
    setError('')
    try {
      onChanged(await bumpListing(listing, userId))
      setDone(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '끌어올리지 못했어요. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => void bump()}
        disabled={busy || !ready}
        className="block min-h-11 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-base font-semibold text-gray-800 active:bg-gray-100 disabled:opacity-50"
      >
        {busy ? '끌어올리는 중…' : '끌어올리기'}
      </button>
      {done ? (
        <p role="status" className="mt-1 text-xs text-green-700">목록 맨 위로 올렸어요. {formatDateTime(next)}(보스턴 시간)부터 다시 끌어올릴 수 있어요.</p>
      ) : (
        <p className="mt-1 text-xs text-gray-500">
          {ready
            ? `글을 목록 맨 위로 올려요. ${BUMP_INTERVAL_DAYS}일에 한 번 할 수 있어요.`
            : `${formatDateTime(next)}(보스턴 시간)부터 다시 끌어올릴 수 있어요. (${BUMP_INTERVAL_DAYS}일에 한 번)`}
        </p>
      )}
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  )
}

/** 판매자용: 글을 지우지 않고 홈 목록에서만 내리거나 다시 올린다. */
function HideToggle({ listing, userId, onChanged }: { listing: Listing; userId: string; onChanged: (listing: Listing) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hidden = Boolean(listing.hidden)

  async function toggle() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      onChanged(await setListingHidden(listing, userId, !hidden))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy}
        className="block min-h-11 w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-base font-semibold text-gray-800 active:bg-gray-100 disabled:opacity-60"
      >
        {busy ? '바꾸는 중…' : hidden ? '숨기기 해제 (목록에 다시 보이기)' : '목록에서 숨기기'}
      </button>
      {!hidden && <p className="mt-1 text-xs text-gray-500">글을 지우지 않고 홈 목록에서만 내려요. 이미 댓글을 단 사람, 거래 중인 구매자, 관심에 담은 사람은 여전히 볼 수 있어요.</p>}
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  )
}

/** 사진 1~5장. 폰에서는 옆으로 밀어서, 넓은 화면에서는 ‹ › 버튼으로 넘긴다. */
function PhotoSlider({ urls, title, grayscale }: { urls: string[]; title: string; grayscale: boolean }) {
  const [index, setIndex] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const current = Math.min(index, urls.length - 1)

  /** 버튼으로 앞/뒤 사진으로 넘긴다 (마우스로는 옆으로 밀기 어렵기 때문) */
  function go(step: number) {
    const target = Math.max(0, Math.min(urls.length - 1, current + step))
    box.current?.scrollTo({ left: target * box.current.clientWidth, behavior: 'smooth' })
  }

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const box = event.currentTarget
    setIndex(Math.round(box.scrollLeft / Math.max(1, box.clientWidth)))
  }

  return (
    <div className="relative bg-gray-100">
      <div ref={box} onScroll={handleScroll} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]">
        {urls.map((url, i) => (
          <img
            key={`${i}-${url}`}
            src={url}
            alt={`${title} 사진 ${i + 1}`}
            className={`aspect-square w-full shrink-0 snap-center object-contain ${grayscale ? 'grayscale' : ''}`}
          />
        ))}
      </div>
      {urls.length > 1 && (
        <span className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">
          {current + 1} / {urls.length}
        </span>
      )}
      {urls.length > 1 && (['prev', 'next'] as const).map((side) => (
        <button
          key={side}
          type="button"
          aria-label={side === 'prev' ? '이전 사진' : '다음 사진'}
          onClick={() => go(side === 'prev' ? -1 : 1)}
          disabled={side === 'prev' ? current === 0 : current === urls.length - 1}
          className={`absolute top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl text-gray-800 shadow disabled:opacity-30 md:flex ${
            side === 'prev' ? 'left-3' : 'right-3'
          }`}
        >
          {side === 'prev' ? '‹' : '›'}
        </button>
      ))}
    </div>
  )
}

/** 판매자 정보: 닉네임 · BU 인증 뱃지 · 평점 · 거래 완료 횟수 */
function SellerCard({ seller, isMe, children }: { seller: Seller | null; isMe: boolean; children?: ReactNode }) {
  return (
    <section aria-label="판매자 정보" className="border-t border-gray-200 p-4">
      <p className="text-xs font-semibold text-gray-500">판매자</p>
      <div className="mt-1 flex items-center gap-3">
        {seller && <Avatar userId={seller.id} nickname={seller.nickname} avatarUrl={seller.avatar_url} avatarColor={seller.avatar_color} size="md" />}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="break-words text-base font-bold text-gray-900">
              {seller?.nickname || '알 수 없음'}{isMe && ' (나)'}
            </p>
            {/* 가입은 bu.edu 인증을 거친 사람만 할 수 있어서 모든 판매자가 인증된 학생이다. */}
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-xs font-semibold text-blue-700">✔ BU 인증</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <RatingSummary ratingAvg={seller?.rating_avg ?? null} ratingCount={seller?.rating_count ?? 0} />
            <span className="text-sm text-gray-800">거래 완료 {seller?.completed_count ?? 0}회</span>
          </div>
        </div>
      </div>
      {/* 계정 신고: 내 글에는 보이지 않는다 */}
      {!isMe && <div className="mt-1 -ml-1">{children}</div>}
    </section>
  )
}
