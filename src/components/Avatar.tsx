import { useState } from 'react'
import { AVATAR_COLORS, colorNumberOf } from '../lib/avatar'

const SIZES = {
  sm: 'h-6 w-6 text-xs',      // 댓글 쓴 사람
  md: 'h-11 w-11 text-lg',    // 상세 화면의 판매자
  lg: 'h-14 w-14 text-2xl',   // 내 활동의 프로필
  xl: 'h-24 w-24 text-4xl',   // 프로필 수정 화면의 미리보기
} as const

interface Props {
  userId: string
  nickname: string | null | undefined
  /** 프로필 사진 주소. 없으면 닉네임 첫 글자 동그라미 */
  avatarUrl?: string | null
  /** 동그라미 색 번호(1~8). 없으면 사용자 id 로 자동으로 정한다 */
  avatarColor?: number | null
  size?: keyof typeof SIZES
  /** 사진에서 보여 줄 위치(CSS object-position). 프로필 수정 화면의 미리보기에서만 쓴다 */
  objectPosition?: string
}

/**
 * 프로필 사진. 사진이 없거나 불러오지 못하면 기본 이미지(닉네임 첫 글자 동그라미)를 보여 준다.
 * 이름이 바로 옆에 적혀 있는 곳에서만 쓰므로 화면 낭독기에는 읽히지 않게 한다.
 */
export default function Avatar({ userId, nickname, avatarUrl, avatarColor, size = 'md', objectPosition }: Props) {
  // 불러오지 못한 주소를 기억해 둔다. 주소가 바뀌면 다시 시도한다.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null)
  const shape = `${SIZES[size]} shrink-0 rounded-full`
  if (avatarUrl && avatarUrl !== brokenUrl) {
    return (
      <img src={avatarUrl} alt="" aria-hidden="true" loading="lazy" decoding="async" draggable={false}
        style={objectPosition ? { objectPosition } : undefined}
        onError={() => setBrokenUrl(avatarUrl)} className={`${shape} bg-gray-100 object-cover`} />
    )
  }
  const color = AVATAR_COLORS[colorNumberOf(userId, avatarColor) - 1].value
  return (
    <span aria-hidden="true" style={{ backgroundColor: color }}
      className={`${shape} grid select-none place-items-center font-semibold leading-none text-white`}>
      {Array.from((nickname ?? '').trim())[0] ?? '?'}
    </span>
  )
}
