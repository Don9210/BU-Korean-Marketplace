import { CATEGORIES, PLACES, MAX_IMAGES, PLACE_DETAIL_MAX, type Category, type Place } from './constants'
import { LISTING_IMAGE_BUCKET, ownedImagePath, removeListingImages } from './listing-images'
import { supabase } from './supabase'
import type { Listing } from './types'

const DAY_MS = 24 * 60 * 60 * 1000
/** 끌어올리기 간격(일). DB(4-1 trigger)도 같은 값으로 검사한다 */
export const BUMP_INTERVAL_DAYS = 3
/** 예약은 며칠 뒤까지 할 수 있는지. DB 도 같은 값으로 검사한다 */
export const SCHEDULE_MAX_DAYS = 60

/** 공개 시각(숫자). DB 에 공개 시각 칸이 아직 없으면 등록 시각을 쓴다 */
export function publishedTime(listing: Listing): number {
  return Date.parse(listing.published_at ?? listing.created_at)
}

/** 아직 공개 전인 예약 글인지 */
export function isScheduled(listing: Listing): boolean {
  return publishedTime(listing) > Date.now()
}

/** 다시 끌어올릴 수 있게 되는 시각(숫자). 이미 지났으면 지금 끌어올릴 수 있다 */
export function nextBumpTime(listing: Listing): number {
  return publishedTime(listing) + BUMP_INTERVAL_DAYS * DAY_MS
}

// 예약·끌어올리기 시각은 전부 보스턴 시간으로 입력하고 보여 준다.
// 직거래가 보스턴에서 이루어지므로, 한국에 있는 동안 예약해도 보스턴 시각으로 맞춘다. (서머타임은 자동 반영)
const BOSTON_TIME_ZONE = 'America/New_York'
const BOSTON_PARTS = new Intl.DateTimeFormat('en-US', {
  timeZone: BOSTON_TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

/** 시각을 날짜·시간 입력칸(datetime-local) 값 'YYYY-MM-DDTHH:mm' 으로 바꾼다. 보스턴 시간 기준 */
export function toDateTimeInput(time: number | string): string {
  const parts: Record<string, string> = {}
  for (const part of BOSTON_PARTS.formatToParts(new Date(time))) parts[part.type] = part.value
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

/** 날짜·시간 입력칸 값(보스턴 시간)을 실제 시각(숫자)으로 바꾼다. 잘못된 값이면 NaN */
export function fromDateTimeInput(text: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return Number.NaN
  // 입력한 숫자를 일단 UTC 로 읽고, 그 시각이 보스턴에서 몇 시로 보이는지와의 차이만큼 옮긴다. (두 번 하면 서머타임 경계도 맞는다)
  const wall = Date.parse(`${text.slice(0, 16)}:00Z`)
  let time = wall
  for (let i = 0; i < 2; i += 1) time += wall - Date.parse(`${toDateTimeInput(time)}:00Z`)
  return time
}

/** "1월 10일 오후 3:00" (보스턴 시간) */
export function formatDateTime(time: number | string): string {
  return new Date(time).toLocaleString('ko-KR', { timeZone: BOSTON_TIME_ZONE, month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export interface ListingDraft {
  title: string
  price: string
  /** 선택. 원화로도 받을 때의 금액(원). 비우면 달러로만 거래 */
  priceKrw: string
  /** "가격 제안 받아요" 체크. 무료 나눔이면 저장할 때 꺼진다 */
  negotiable: boolean
  /** 예약 게시 시각(입력칸 값, 보스턴 시간 'YYYY-MM-DDTHH:mm'). 비우면 지금 바로 올린다 */
  publishAt: string
  category: Category | ''
  place: Place | ''
  /** 장소가 '기타'일 때 직접 적는 곳. 다른 장소를 고르면 저장하지 않는다 */
  placeDetail: string
  description: string
}

export interface ListingPhoto {
  id: string
  previewUrl: string
  file?: File
  existingUrl?: string
}

/** 원화 칸에 적은 글자를 숫자로 바꾼다. 쉼표는 허용한다. 비어 있으면 null, 잘못 적었으면 NaN */
export function parseKrw(text: string): number | null {
  const digits = text.replace(/[,\s]/g, '')
  if (!digits) return null
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN
}

export function validateListing(draft: ListingDraft, photoCount: number): string | null {
  if (photoCount < 1 || photoCount > MAX_IMAGES) return `사진을 1~${MAX_IMAGES}장 추가해 주세요.`
  const titleLength = Array.from(draft.title.trim()).length
  if (titleLength < 1 || titleLength > 60) return '제목을 1~60자로 입력해 주세요.'
  if (!/^\d+$/.test(draft.price.trim()) || Number(draft.price) > 2147483647) {
    return '가격은 0 이상의 달러 정수로 입력해 주세요. (최대 $2,147,483,647)'
  }
  const krw = parseKrw(draft.priceKrw)
  if (krw !== null) {
    if (!Number.isInteger(krw) || krw < 1 || krw > 2147483647) return '원화 가격은 숫자만 입력해 주세요. (예: 30000)'
    if (Number(draft.price) === 0) return '무료 나눔에는 원화 가격을 적을 수 없어요. 원화 칸을 비워 주세요.'
  }
  if (!(CATEGORIES as readonly string[]).includes(draft.category)) return '카테고리를 선택해 주세요.'
  if (!(PLACES as readonly string[]).includes(draft.place)) return '거래 장소를 선택해 주세요.'
  if (draft.place === '기타') {
    const detailLength = Array.from(draft.placeDetail.trim()).length
    if (detailLength < 1) return '거래할 장소를 직접 적어 주세요. (예: CAS 건물 앞)'
    if (detailLength > PLACE_DETAIL_MAX) return `거래 장소는 ${PLACE_DETAIL_MAX}자 이하로 적어 주세요.`
  }
  if (Array.from(draft.description).length > 2000) return '설명은 2,000자 이하로 입력해 주세요.'
  if (draft.publishAt) {
    const time = fromDateTimeInput(draft.publishAt)
    if (Number.isNaN(time)) return '예약 시각을 다시 선택해 주세요.'
    if (time <= Date.now()) return '예약 시각은 지금보다 뒤여야 해요.'
    if (time > Date.now() + SCHEDULE_MAX_DAYS * DAY_MS) return `예약은 ${SCHEDULE_MAX_DAYS}일 뒤까지만 할 수 있어요.`
  }
  return null
}

export async function loadOwnedListing(id: string, userId: string): Promise<Listing | null> {
  const { data, error } = await supabase.from('listings').select('*')
    .eq('id', id).eq('seller_id', userId).maybeSingle()
  if (error) throw error
  return data as Listing | null
}

export async function saveListing({ id, userId, original, draft, photos }: {
  id: string
  userId: string
  original: Listing | null
  draft: ListingDraft
  photos: ListingPhoto[]
}): Promise<Listing> {
  const validationError = validateListing(draft, photos.length)
  if (validationError) throw new Error(validationError)
  if (original && original.seller_id !== userId) throw new Error('내 글만 수정할 수 있어요.')
  const uploadedPaths: string[] = []
  const imageUrls: string[] = []

  try {
    for (const photo of photos) {
      if (photo.existingUrl) {
        if (!original?.image_urls.includes(photo.existingUrl)) throw new Error('사진 정보를 다시 확인해 주세요.')
        imageUrls.push(photo.existingUrl)
      } else if (photo.file) {
        const path = `${userId}/${crypto.randomUUID()}.jpg`
        const { error } = await supabase.storage.from(LISTING_IMAGE_BUCKET)
          .upload(path, photo.file, { contentType: 'image/jpeg', upsert: false })
        if (error) throw error
        uploadedPaths.push(path)
        imageUrls.push(supabase.storage.from(LISTING_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl)
      } else {
        throw new Error('사진을 다시 선택해 주세요.')
      }
    }
  } catch {
    // 아직 DB 요청 전이므로 이번에 올린 사진을 안전하게 정리할 수 있다.
    await removeListingImages(uploadedPaths)
    throw new Error('사진을 올리지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.')
  }

  const values = {
    title: draft.title.trim(), price: Number(draft.price), price_krw: parseKrw(draft.priceKrw),
    negotiable: draft.negotiable && Number(draft.price) > 0, category: draft.category,
    place: draft.place, place_detail: draft.place === '기타' ? draft.placeDetail.trim() : null, description: draft.description.trim(), image_urls: imageUrls,
  }
  // 공개 시각은 새 글과 아직 공개 전인 예약 글에서만 보낸다. (이미 공개된 글의 공개 시각을 바꾸는 것은 끌어올리기뿐)
  const wasScheduled = original ? isScheduled(original) : false
  const publish: { published_at?: string } = {}
  if (!original || wasScheduled) {
    if (draft.publishAt) publish.published_at = new Date(fromDateTimeInput(draft.publishAt)).toISOString()
    else if (wasScheduled) publish.published_at = new Date().toISOString() // 예약을 풀고 지금 공개
  }
  const query = original
    ? supabase.from('listings').update({ ...values, ...publish }).eq('id', id).eq('seller_id', userId)
    : supabase.from('listings').insert({ ...values, ...publish, id, seller_id: userId })
  const { data, error } = await query.select('*').single()
  let saved = data as Listing | null

  if (error) {
    // 응답을 잃었어도 저장됐을 수 있다. 확인 없이 사진을 지우지 않는다.
    let persisted: Listing | null = null
    try { persisted = await loadOwnedListing(id, userId) } catch { /* 결과 불명: 사진 보존 */ }
    if (persisted && persisted.title === values.title && persisted.price === values.price && persisted.price_krw === values.price_krw && Boolean(persisted.negotiable) === values.negotiable &&
      persisted.category === values.category && persisted.place === values.place && (persisted.place_detail ?? null) === values.place_detail &&
      persisted.description === values.description && JSON.stringify(persisted.image_urls) === JSON.stringify(imageUrls)) {
      saved = persisted
    } else {
      // 명확한 DB 거부일 때만 이번 사진을 정리한다. 네트워크 오류는 저장 여부가 불명확하다.
      if (/^[0-9A-Z]{5}$/.test(error.code) && error.code !== '23505') {
        await removeListingImages(uploadedPaths)
      }
      throw new Error('글을 저장하지 못했어요. 내 활동에서 저장 여부를 확인한 뒤 다시 시도해 주세요.')
    }
  }
  if (!saved) throw new Error('저장 결과를 확인하지 못했어요. 내 활동을 확인해 주세요.')

  const removed = (original?.image_urls ?? []).filter((url) => !imageUrls.includes(url))
    .map((url) => ownedImagePath(url, userId)).filter((path): path is string => Boolean(path))
  await removeListingImages(removed)
  return saved
}

export async function deleteListing(listing: Listing, userId: string) {
  if (listing.seller_id !== userId) throw new Error('내 글만 삭제할 수 있어요.')
  if (listing.buyer_confirmed_at) throw new Error('구매자가 확인한 거래는 삭제할 수 없어요.')
  const { data, error } = await supabase.from('listings').delete()
    .eq('id', listing.id).eq('seller_id', userId).is('buyer_confirmed_at', null).select('id')
  if (error || !data?.length) throw new Error('글을 삭제하지 못했어요. 새로고침 후 다시 확인해 주세요.')
  await removeListingImages(listing.image_urls.map((url) => ownedImagePath(url, userId))
    .filter((path): path is string => Boolean(path)))
}

/** 판매자: 글을 홈 목록에서 숨기거나(hidden = true) 다시 보이게 한다. 글·댓글·관심은 그대로 남는다. */
export async function setListingHidden(listing: Listing, userId: string, hidden: boolean): Promise<Listing> {
  const { data, error } = await supabase.from('listings').update({ hidden })
    .eq('id', listing.id).eq('seller_id', userId).select('*').maybeSingle()
  if (error || !data) throw new Error(hidden ? '글을 숨기지 못했어요. 다시 시도해 주세요.' : '숨기기를 풀지 못했어요. 다시 시도해 주세요.')
  return data as Listing
}

/** 판매자: 글을 목록 맨 위로 끌어올린다. 3일에 한 번, 판매중인 글만 (DB 가 검사하고 시각도 DB 가 정한다). */
export async function bumpListing(listing: Listing, userId: string): Promise<Listing> {
  const { data, error } = await supabase.from('listings').update({ published_at: new Date().toISOString() })
    .eq('id', listing.id).eq('seller_id', userId).select('*').maybeSingle()
  if (error) {
    if (error.code === 'P0001') throw new Error(error.message) // DB 가 보낸 한글 안내 (예: 3일에 한 번만)
    throw new Error('끌어올리지 못했어요. 다시 시도해 주세요.')
  }
  if (!data) throw new Error('내 글만 끌어올릴 수 있어요.')
  return data as Listing
}
