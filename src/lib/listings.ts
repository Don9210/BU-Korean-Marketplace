import { CATEGORIES, PLACES, MAX_IMAGES, PLACE_DETAIL_MAX, type Category, type Place } from './constants'
import { compressListingImage, LISTING_IMAGE_BUCKET, makeListingThumbnail, ownedImagePath, removeListingImages, thumbnailOf, type PhotoRotation } from './listing-images'
import { supabase } from './supabase'
import type { Listing } from './types'

const DAY_MS = 24 * 60 * 60 * 1000
/** 끌어올리기 간격(일). DB(4-1 trigger)도 같은 값으로 검사한다 */
export const BUMP_INTERVAL_DAYS = 3
/** 거래 가능 날짜는 며칠 뒤까지 고를 수 있는지. DB 도 같은 값으로 검사한다 */
export const AVAILABLE_FROM_MAX_DAYS = 120

/** 공개 시각(숫자). DB 에 공개 시각 칸이 아직 없으면 등록 시각을 쓴다 */
export function publishedTime(listing: Listing): number {
  return Date.parse(listing.published_at ?? listing.created_at)
}

/** 다시 끌어올릴 수 있게 되는 시각(숫자). 이미 지났으면 지금 끌어올릴 수 있다 */
export function nextBumpTime(listing: Listing): number {
  return publishedTime(listing) + BUMP_INTERVAL_DAYS * DAY_MS
}

// 끌어올리기 시각과 거래 가능 날짜는 전부 보스턴 시간으로 보여 준다.
// 직거래가 보스턴에서 이루어지므로, 한국에 있는 동안 글을 써도 보스턴 날짜로 맞춘다. (서머타임은 자동 반영)
const BOSTON_TIME_ZONE = 'America/New_York'

/** 보스턴의 날짜 'YYYY-MM-DD'. 며칠 뒤(days)의 날짜도 구할 수 있다 */
export function bostonDate(days = 0, time = Date.now()): string {
  // en-CA 는 날짜를 'YYYY-MM-DD' 로 적는다
  const today = new Date(time).toLocaleDateString('en-CA', { timeZone: BOSTON_TIME_ZONE })
  if (!days) return today
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/** 아직 오지 않은 거래 가능 날짜를 "1월 10일"로. 날짜가 없거나 오늘·지난 날짜면 null (지금 거래 가능) */
export function availableFromLabel(listing: Listing): string | null {
  const date = listing.available_from
  if (!date || date <= bostonDate()) return null
  const [, month, day] = date.split('-')
  return `${Number(month)}월 ${Number(day)}일`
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
  /** 거래 가능 날짜(입력칸 값 'YYYY-MM-DD', 보스턴 날짜). 비우면 지금 바로 거래 가능 */
  availableFrom: string
  category: Category | ''
  place: Place | ''
  /** 장소가 '기타'일 때 직접 적는 곳. 다른 장소를 고르면 저장하지 않는다 */
  placeDetail: string
  description: string
}

export interface ListingPhoto {
  id: string
  previewUrl: string
  /** 새로 고른 사진: 돌리지 않은 채로 압축한 파일 */
  file?: File
  /** 새로 고른 사진: 사용자가 고른 원본. 돌린 사진은 저장할 때 여기서 한 번만 만든다 */
  source?: File
  /** 새로 고른 사진: 오른쪽으로 돌린 각도 */
  rotation?: PhotoRotation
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
  if (draft.availableFrom) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.availableFrom)) return '거래 가능 날짜를 다시 선택해 주세요.'
    if (draft.availableFrom > bostonDate(AVAILABLE_FROM_MAX_DAYS)) return `거래 가능 날짜는 ${AVAILABLE_FROM_MAX_DAYS}일 뒤까지만 고를 수 있어요.`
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
  // 돌린 사진은 원본에서 한 번만 다시 만든다. (여러 번 돌려도 화질이 거듭 나빠지지 않는다)
  // 올리기 전에 해서, 실패하면 인터넷 문제가 아니라 사진 문제라고 알려 준다.
  const files: (File | undefined)[] = []
  for (const { file, source, rotation } of photos) {
    files.push(source && rotation ? await compressListingImage(source, rotation) : file)
  }

  const uploadedPaths: string[] = []
  const imageUrls: string[] = []

  try {
    for (const [index, photo] of photos.entries()) {
      const file = files[index]
      if (photo.existingUrl) {
        if (!original?.image_urls.includes(photo.existingUrl)) throw new Error('사진 정보를 다시 확인해 주세요.')
        imageUrls.push(photo.existingUrl)
      } else if (file) {
        const path = `${userId}/${crypto.randomUUID()}.jpg`
        const { error } = await supabase.storage.from(LISTING_IMAGE_BUCKET)
          .upload(path, file, { contentType: 'image/jpeg', upsert: false })
        if (error) throw error
        uploadedPaths.push(path)
        // 목록용 작은 사진도 같이 올린다. 실패해도 글은 저장한다 (목록이 원본을 대신 보여 준다).
        try {
          await supabase.storage.from(LISTING_IMAGE_BUCKET)
            .upload(thumbnailOf(path), await makeListingThumbnail(file), { contentType: 'image/jpeg', upsert: false })
        } catch { /* 작은 사진 없이 진행 */ }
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
  // 거래 가능 날짜: 오늘이거나 지난 날짜는 "지금 거래 가능"이므로 비운다.
  // 날짜를 고르지 않았고 원래도 없던 글이면 이 칸을 보내지 않는다. (DB 에 칸이 아직 없어도 저장되게)
  const availableFrom = draft.availableFrom > bostonDate() ? draft.availableFrom : null
  const available: { available_from?: string | null } = {}
  if (availableFrom || original?.available_from) available.available_from = availableFrom
  const query = original
    ? supabase.from('listings').update({ ...values, ...available }).eq('id', id).eq('seller_id', userId)
    : supabase.from('listings').insert({ ...values, ...available, id, seller_id: userId })
  const { data, error } = await query.select('*').single()
  let saved = data as Listing | null

  if (error) {
    // DB 가 이유를 적어 거절한 경우(P0001)는 저장되지 않은 것이 확실하다. 이번 사진을 지우고 그 이유를 그대로 보여 준다.
    if (error.code === 'P0001') {
      await removeListingImages(uploadedPaths)
      throw new Error(error.message)
    }
    // 응답을 잃었어도 저장됐을 수 있다. 확인 없이 사진을 지우지 않는다.
    let persisted: Listing | null = null
    try { persisted = await loadOwnedListing(id, userId) } catch { /* 결과 불명: 사진 보존 */ }
    const sameText = persisted !== null && persisted.title === values.title && persisted.price === values.price && persisted.price_krw === values.price_krw && Boolean(persisted.negotiable) === values.negotiable &&
      persisted.category === values.category && persisted.place === values.place && (persisted.place_detail ?? null) === values.place_detail &&
      persisted.description === values.description && (persisted.available_from ?? null) === availableFrom
    if (persisted && sameText && JSON.stringify(persisted.image_urls) === JSON.stringify(imageUrls)) {
      saved = persisted
    } else if (persisted && !original && error.code === '23505') {
      // 새 글인데 "이미 있는 글"이라고 거절됨: 앞선 시도가 저장됐고 응답만 잃은 것이다.
      // 글은 이미 올라가 있으므로 이번에 다시 올린 사진만 지우고 저장된 글로 끝낸다.
      await removeListingImages(uploadedPaths)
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
  if (listing.reported) throw new Error('신고로 내려간 글은 삭제할 수 없어요. 운영자가 확인하고 있어요.')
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
