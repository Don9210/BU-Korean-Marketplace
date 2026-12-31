import { supabase } from './supabase'

export const LISTING_IMAGE_BUCKET = 'listing-images'
const SUPPORTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** 목록용 작은 사진의 긴 변(px). 폰 목록 칸(96px)과 넓은 화면의 격자 칸에서 모두 선명한 크기다. */
const THUMB_SIDE = 600

/** 사진을 오른쪽(시계 방향)으로 돌린 각도 */
export type PhotoRotation = 0 | 90 | 180 | 270

/** 사진을 긴 변 maxSide 이하로 줄이고, rotation 만큼 오른쪽으로 돌려 JPEG 로 만든다. */
async function resizeToJpeg(file: Blob, maxSide: number, quality: number, rotation: PhotoRotation = 0): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('사진을 읽지 못했어요. 다른 사진을 선택해 주세요.'))
      image.src = sourceUrl
    })
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))
    // 90도·270도로 돌리면 가로와 세로가 서로 바뀐다
    const sideways = rotation === 90 || rotation === 270
    canvas.width = sideways ? height : width
    canvas.height = sideways ? width : height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('사진을 준비하지 못했어요. 브라우저를 다시 열어 주세요.')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    // 캔버스 한가운데를 기준으로 돌린 다음 그린다
    context.translate(canvas.width / 2, canvas.height / 2)
    context.rotate((rotation * Math.PI) / 180)
    context.drawImage(image, -width / 2, -height / 2, width, height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new Error('사진 압축에 실패했어요.')), 'image/jpeg', quality)
    })
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}

/** 업로드 전에 긴 변을 1600px 이하로 줄이고 JPEG로 압축한다. rotation 을 주면 그만큼 오른쪽으로 돌린다. */
export async function compressListingImage(file: File, rotation: PhotoRotation = 0): Promise<File> {
  if (!SUPPORTED_TYPES.includes(file.type)) {
    throw new Error('JPG, PNG, WebP 사진을 선택해 주세요. HEIC 사진은 JPG로 변환해 주세요.')
  }
  const blob = await resizeToJpeg(file, 1600, 0.82, rotation)
  if (blob.size > 5 * 1024 * 1024) throw new Error('사진이 너무 커요. 더 작은 사진을 선택해 주세요.')
  return new File([blob], `${crypto.randomUUID()}.jpg`, { type: 'image/jpeg' })
}

/** 목록에 쓸 작은 사진을 만든다. (목록에서 큰 원본을 받지 않게 해서 전송량을 아낀다) */
export function makeListingThumbnail(file: Blob): Promise<Blob> {
  return resizeToJpeg(file, THUMB_SIDE, 0.8)
}

/** 원본 사진 경로(또는 주소) → 작은 사진 경로(또는 주소). "abc.jpg" 옆에 "abc.thumb.jpg" 로 둔다. */
export function thumbnailOf(pathOrUrl: string): string {
  return pathOrUrl.endsWith('.thumb.jpg') ? pathOrUrl : pathOrUrl.replace(/[.]jpg$/, '.thumb.jpg')
}

export function ownedImagePath(url: string, userId: string): string | null {
  const base = supabase.storage.from(LISTING_IMAGE_BUCKET).getPublicUrl('').data.publicUrl
  if (!url.startsWith(base)) return null
  try {
    const path = decodeURIComponent(url.slice(base.length))
    return path.startsWith(`${userId}/`) && !path.split('/').includes('..') ? path : null
  } catch {
    return null
  }
}

/** DB에 반영된 뒤 필요 없어진 본인 사진만 정리한다. 정리 실패로 저장 성공을 취소하지 않는다. */
export async function removeListingImages(paths: string[]) {
  if (!paths.length) return
  try {
    // 원본을 지울 때 그 옆의 작은 사진도 같이 지운다 (없는 파일은 그냥 넘어간다)
    const { error } = await supabase.storage.from(LISTING_IMAGE_BUCKET).remove([...new Set(paths.flatMap((path) => [path, thumbnailOf(path)]))])
    if (error) console.warn('사용하지 않는 사진을 정리하지 못했습니다.', error.message)
  } catch {
    console.warn('사용하지 않는 사진을 정리하지 못했습니다.')
  }
}
