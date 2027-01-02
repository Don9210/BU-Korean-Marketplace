import { supabase } from './supabase'

// 프로필 사진과 기본 이미지(닉네임 첫 글자 동그라미). (supabase/schema.sql 1-1, 4-7, 6)
// 사진은 선택이다. 없으면 동그라미를 보여 주고, 동그라미 색은 정해진 8가지 중 하나다.

export const PROFILE_IMAGE_BUCKET = 'profile-images'
/** 프로필 사진의 한 변(px). 가운데를 정사각형으로 잘라 이 크기로 줄인다. */
export const AVATAR_SIDE = 256
const SUPPORTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/**
 * 동그라미 색 8가지. DB 에는 번호(1~8)만 저장한다. 글자는 모두 흰색이고, 흰 글자가 잘 읽히는 진한 색만 골랐다.
 * 순서를 바꾸거나 빼면 이미 고른 사람의 색이 달라지니, 바꿀 때는 색 값만 고친다.
 */
export const AVATAR_COLORS = [
  { name: '빨강', value: '#b91c1c' },
  { name: '주황', value: '#c2410c' },
  { name: '갈색', value: '#92400e' },
  { name: '초록', value: '#15803d' },
  { name: '청록', value: '#0f766e' },
  { name: '파랑', value: '#1d4ed8' },
  { name: '보라', value: '#7e22ce' },
  { name: '분홍', value: '#be185d' },
] as const

/** 색을 고르지 않은 사람의 색 번호(1~8). 사용자 id 로 정해서 닉네임을 바꿔도 그대로다. */
export function autoColorNumber(userId: string): number {
  let sum = 0
  for (const char of userId) sum = (sum * 31 + char.charCodeAt(0)) % 1_000_003
  return (sum % AVATAR_COLORS.length) + 1
}

/** 이 사람의 동그라미 색 번호. 고른 색이 있으면 그것, 없거나 범위를 벗어나면 자동 색. */
export function colorNumberOf(userId: string, picked: number | null | undefined): number {
  return picked && Number.isInteger(picked) && picked >= 1 && picked <= AVATAR_COLORS.length ? picked : autoColorNumber(userId)
}

/** 사진 파일을 브라우저가 읽을 수 있는 그림으로 연다. 다 쓴 뒤에는 돌려받은 close 를 부른다. */
async function openImage(file: Blob): Promise<{ image: HTMLImageElement; close: () => void }> {
  const sourceUrl = URL.createObjectURL(file)
  const close = () => URL.revokeObjectURL(sourceUrl)
  const image = new Image()
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('사진을 읽지 못했어요. 다른 사진을 선택해 주세요.'))
      image.src = sourceUrl
    })
    if (Math.min(image.naturalWidth, image.naturalHeight) < 1) throw new Error('사진을 읽지 못했어요. 다른 사진을 선택해 주세요.')
    return { image, close }
  } catch (failure) {
    close()
    throw failure
  }
}

/**
 * 고른 사진을 살펴본다. 정사각형으로 자를 때 남는 쪽이 어디인지 알려 준다.
 *   axis: 'x' = 가로로 길어서 좌우로 옮길 수 있음 / 'y' = 세로로 길어서 위아래로 옮길 수 있음 / null = 정사각형
 *   slack: 긴 변이 짧은 변보다 얼마나 더 긴지 (긴 변 ÷ 짧은 변 − 1). 끌어서 옮길 때 거리 계산에 쓴다
 */
export async function inspectAvatarSource(file: File): Promise<{ axis: 'x' | 'y' | null; slack: number }> {
  if (!SUPPORTED_TYPES.includes(file.type)) {
    throw new Error('JPG, PNG, WebP 사진을 선택해 주세요. HEIC 사진은 JPG로 변환해 주세요.')
  }
  const { image, close } = await openImage(file)
  try {
    const width = image.naturalWidth, height = image.naturalHeight
    const slack = Math.max(width, height) / Math.min(width, height) - 1
    return { axis: width > height ? 'x' : height > width ? 'y' : null, slack }
  } finally {
    close()
  }
}

/**
 * 고른 사진을 정사각형으로 잘라 256px JPEG 로 만든다(약 30KB). 휴대폰 사진의 방향은 브라우저가 맞춰 준다.
 * position 은 남는 쪽에서 어디를 쓸지다. 0 = 왼쪽(위쪽) 끝, 0.5 = 가운데(기본), 1 = 오른쪽(아래쪽) 끝.
 */
export async function makeAvatarImage(file: File, position = 0.5): Promise<Blob> {
  if (!SUPPORTED_TYPES.includes(file.type)) {
    throw new Error('JPG, PNG, WebP 사진을 선택해 주세요. HEIC 사진은 JPG로 변환해 주세요.')
  }
  const { image, close } = await openImage(file)
  try {
    const side = Math.min(image.naturalWidth, image.naturalHeight)
    const at = Math.min(1, Math.max(0, position))
    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_SIDE
    canvas.height = AVATAR_SIDE
    const context = canvas.getContext('2d')
    if (!context) throw new Error('사진을 준비하지 못했어요. 브라우저를 다시 열어 주세요.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, AVATAR_SIDE, AVATAR_SIDE)
    // 남는 쪽에서 고른 위치의 정사각형만 잘라서 그린다 (정사각형 사진이면 남는 쪽이 없다)
    context.drawImage(image, (image.naturalWidth - side) * at, (image.naturalHeight - side) * at, side, side, 0, 0, AVATAR_SIDE, AVATAR_SIDE)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('사진 압축에 실패했어요.')), 'image/jpeg', 0.8)
    })
  } finally {
    close()
  }
}

/** 내 폴더에 새 이름으로 올리고 주소를 돌려준다. 이름이 매번 달라서 바꾼 뒤 예전 사진이 계속 보이는 일이 없다. */
export async function uploadAvatar(userId: string, image: Blob): Promise<string> {
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage.from(PROFILE_IMAGE_BUCKET)
    .upload(path, image, { contentType: 'image/jpeg', cacheControl: '31536000' })
  if (error) throw new Error('사진을 올리지 못했어요. 다시 시도해 주세요.')
  return supabase.storage.from(PROFILE_IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
}

/** 사진 주소 → 내 폴더 안의 경로. 내 것이 아니면 null. */
function ownedAvatarPath(url: string, userId: string): string | null {
  const base = supabase.storage.from(PROFILE_IMAGE_BUCKET).getPublicUrl('').data.publicUrl
  if (!url.startsWith(base)) return null
  try {
    const path = decodeURIComponent(url.slice(base.length))
    return path.startsWith(`${userId}/`) && !path.split('/').includes('..') ? path : null
  } catch {
    return null
  }
}

/** 더 쓰지 않는 내 프로필 사진 파일을 지운다. 실패해도 저장 성공을 취소하지 않는다. */
export async function removeAvatarFile(url: string | null | undefined, userId: string) {
  const path = url ? ownedAvatarPath(url, userId) : null
  if (!path) return
  try {
    const { error } = await supabase.storage.from(PROFILE_IMAGE_BUCKET).remove([path])
    if (error) console.warn('예전 프로필 사진을 정리하지 못했습니다.', error.message)
  } catch {
    console.warn('예전 프로필 사진을 정리하지 못했습니다.')
  }
}
