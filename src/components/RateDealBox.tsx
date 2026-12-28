import { useEffect, useState } from 'react'
import { loadDealToRate, submitRating, type DealToRate } from '../lib/ratings'
import type { Listing } from '../lib/types'
import Button from './Button'
import RatingStars from './RatingStars'

/**
 * 평가 유도 칸. 상세 화면의 거래 구역에 끼워 쓴다.
 * 거래가 확정됐고 내가 아직 상대를 평가하지 않았으면 바로 별점을 고를 수 있게 보여 준다.
 * 평가는 여전히 선택이라 "나중에"로 접을 수 있고, 평가할 때까지 내 활동에도 계속 남는다.
 */
export default function RateDealBox({ listing, userId }: { listing: Listing; userId: string }) {
  // undefined = 불러오는 중, null = 평가할 것이 없음
  const [deal, setDeal] = useState<DealToRate | null | undefined>(undefined)
  const [score, setScore] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [later, setLater] = useState(false)

  useEffect(() => {
    let active = true
    void loadDealToRate(listing, userId).then((value) => {
      if (active) setDeal(value)
    }).catch(() => {
      if (active) setDeal(null) // 못 불러와도 내 활동에서 평가할 수 있으니 조용히 넘어간다
    })
    return () => { active = false }
  }, [listing, userId])

  if (done) return <p role="status" className="mt-3 text-sm text-green-700">평가를 보냈어요. 고마워요!</p>
  if (!deal) return null

  const name = deal.partner.nickname || '상대'

  if (later) {
    return (
      <p className="mt-3 text-sm text-gray-600">
        내 활동에서 언제든 평가할 수 있어요.{' '}
        <button type="button" onClick={() => setLater(false)} className="min-h-10 px-1 font-semibold text-brand underline">지금 평가하기</button>
      </p>
    )
  }

  async function handleSubmit() {
    if (!deal || busy) return
    setBusy(true)
    setError('')
    try {
      await submitRating(deal, userId, score)
      setDone(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '평가를 보내지 못했어요. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded-xl bg-red-50 p-4">
      <p className="text-base font-bold text-gray-900">{name} 님({deal.partnerRole})과의 거래는 어땠나요?</p>
      <p className="mt-1 text-xs text-gray-600">별점은 상대의 프로필 평점에 반영돼요. 보낸 뒤에는 고칠 수 없어요.</p>
      <div className="mt-3">
        <RatingStars label={`${name} 님 평가`} value={score} disabled={busy} onChange={setScore} />
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button disabled={busy || !score} onClick={() => void handleSubmit()}>{busy ? '보내는 중…' : '평가 보내기'}</Button>
        <button type="button" disabled={busy} onClick={() => setLater(true)}
          className="min-h-11 shrink-0 rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-800">
          나중에
        </button>
      </div>
    </div>
  )
}
