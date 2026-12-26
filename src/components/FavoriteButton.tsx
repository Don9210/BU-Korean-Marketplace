import { useEffect, useState } from 'react'
import { isFavorite, setFavorite } from '../lib/favorites'
import { IconHeart } from './icons'

/**
 * 관심(하트) 버튼. 상세 화면에서 판매자가 아닌 사람에게만 보여 준다.
 * 누르면 바로 색이 바뀌고, 저장에 실패하면 원래대로 되돌린 뒤 안내한다.
 */
export default function FavoriteButton({ listingId, userId }: { listingId: string; userId: string }) {
  // null = 아직 불러오는 중이거나 불러오지 못함 (DB 에 관심 표가 아직 없을 때 포함) → 버튼을 숨긴다
  const [on, setOn] = useState<boolean | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void isFavorite(listingId, userId).then((value) => {
      if (active) setOn(value)
    }).catch(() => { /* 버튼을 숨긴 채로 둔다. 글 보기에는 지장이 없다. */ })
    return () => { active = false }
  }, [listingId, userId])

  if (on === null) return null

  async function toggle() {
    if (on === null || saving) return
    const next = !on
    setOn(next)
    setSaving(true)
    setError('')
    try {
      await setFavorite(listingId, userId, next)
    } catch {
      setOn(!next)
      setError('관심을 저장하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="shrink-0 text-right">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-pressed={on}
        aria-label={on ? '관심 취소' : '관심에 담기'}
        className={`inline-flex min-h-11 items-center gap-1 rounded-full border px-3 text-sm font-semibold ${
          on ? 'border-brand bg-red-50 text-brand' : 'border-gray-300 text-gray-700 active:bg-gray-100'
        }`}
      >
        <IconHeart className="h-5 w-5" fill={on ? 'currentColor' : 'none'} />
        관심
      </button>
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  )
}
