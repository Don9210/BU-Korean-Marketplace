import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth-context'
import { STATUS_LABELS } from '../lib/constants'
import {
  completeDeal, confirmDeal, loadBuyerCandidates, loadPeople, setListingStatus, type Person,
} from '../lib/deals'
import type { Listing } from '../lib/types'
import Button from './Button'
import RateDealBox from './RateDealBox'

interface Props {
  listing: Listing
  /** 상태가 바뀌면 새 글 정보를 돌려준다. 부모 화면이 이것으로 화면을 갱신한다. */
  onChanged: (listing: Listing) => void
}

/**
 * 기능 5 · 거래 상태 & 완료 확인 조각. 상세 화면에 끼워 쓴다.
 *   <DealSection listing={listing} onChanged={setListing} />
 * - 판매자에게: 판매중/예약중/거래완료 버튼. 예약중일 때 예약 상대 고르기(선택), 거래완료 시 구매자 고르기
 * - 예약 상대에게: "회원님에게 예약해 두었어요" 안내
 * - 선택된 구매자에게: "거래 확인" 버튼
 * - 그 밖의 사람에게는 아무것도 보여 주지 않는다.
 */
export default function DealSection({ listing, onChanged }: Props) {
  const { session } = useAuth()
  const userId = session?.user.id
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 사람 고르기 창. null = 닫힘, 배열 = 열림(후보 목록). picking 은 무엇을 고르는 중인지(예약 상대 / 구매자)
  const [candidates, setCandidates] = useState<Person[] | null>(null)
  const [picking, setPicking] = useState<'reserve' | 'complete'>('complete')
  const [pickedId, setPickedId] = useState('')
  const [buyer, setBuyer] = useState<Person | null>(null)

  const isSeller = userId === listing.seller_id
  // buyer_id 는 예약중일 때는 예약 상대, 거래완료일 때는 구매자다
  const isBuyer = Boolean(userId) && userId === listing.buyer_id && listing.status !== 'available'
  const confirmed = Boolean(listing.buyer_confirmed_at)
  const buyerId = listing.buyer_id

  // 판매자에게 "누구에게 예약했는지 / 누구의 확인을 기다리는지" 보여 주려고 닉네임을 가져온다.
  useEffect(() => {
    if (!isSeller || !buyerId) return
    let active = true
    void loadPeople([buyerId]).then((people) => {
      if (active) setBuyer(people.get(buyerId) ?? null)
    }).catch(() => { /* 닉네임을 못 가져와도 버튼은 쓸 수 있다 */ })
    return () => { active = false }
  }, [isSeller, buyerId])

  if (!userId || (!isSeller && !isBuyer)) return null

  /** 버튼 동작 공통 처리: 중복 클릭 막기 + 오류 문구 보여 주기 */
  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '요청을 처리하지 못했어요. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  // 방금 가져온 닉네임이 지금 고른 사람의 것일 때만 쓴다 (사람을 바꾼 직후 예전 이름이 남지 않게)
  const buyerName = buyer && buyer.id === buyerId ? buyer.nickname : null

  const makeAvailable = () => run(async () => {
    onChanged(await setListingStatus(listing, userId, 'available'))
    setCandidates(null)
  })

  /** 예약 상대 고르기(mode = reserve) 또는 구매자 고르기(mode = complete) 창을 연다. */
  const openPicker = (mode: 'reserve' | 'complete') => run(async () => {
    const people = await loadBuyerCandidates(listing)
    setPicking(mode)
    setCandidates(people)
    // 예약: 이미 고른 사람이 있으면 그 사람, 없으면 "정하지 않음". 거래완료: 예약했던 사람 또는 첫 번째 사람
    const current = people.some((person) => person.id === listing.buyer_id) ? listing.buyer_id as string : ''
    setPickedId(mode === 'reserve' ? current : current || people[0]?.id || '')
  })

  const reserve = () => run(async () => {
    onChanged(await setListingStatus(listing, userId, 'reserved', pickedId || null))
    setCandidates(null)
  })

  const complete = () => run(async () => {
    if (!pickedId) throw new Error('구매자를 선택해 주세요.')
    onChanged(await completeDeal(listing, userId, pickedId))
    setCandidates(null)
  })

  const confirm = () => run(async () => {
    onChanged(await confirmDeal(listing.id, userId))
  })

  // ---------- 구매자 화면 ----------
  if (isBuyer && listing.status === 'reserved') {
    return (
      <section className="border-t border-gray-200 p-4">
        <h2 className="text-lg text-gray-900">예약</h2>
        <p className="mt-2 text-sm text-gray-700">
          판매자가 회원님에게 이 물건을 예약해 두었어요. 만날 시간과 장소는 댓글로 정해 주세요.
        </p>
      </section>
    )
  }

  if (isBuyer) {
    return (
      <section className="border-t border-gray-200 p-4">
        <h2 className="text-lg text-gray-900">거래 확인</h2>
        {confirmed ? (
          <>
            <p className="mt-2 text-sm text-gray-700">거래가 확정됐어요.</p>
            {/* 평가 유도: 확인하자마자 바로 평가할 수 있게 한다 (건너뛸 수 있다) */}
            <RateDealBox listing={listing} userId={userId} />
          </>
        ) : (
          <div className="mt-2 space-y-3">
            <p className="text-sm text-gray-700">
              판매자가 회원님을 구매자로 선택했어요. 물건을 받았다면 거래를 확인해 주세요.
            </p>
            <Button onClick={confirm} disabled={busy}>{busy ? '확인하는 중…' : '거래 확인'}</Button>
          </div>
        )}
        {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      </section>
    )
  }

  // ---------- 판매자 화면 ----------
  return (
    <section className="border-t border-gray-200 p-4">
      <h2 className="text-lg text-gray-900">거래 상태</h2>

      {confirmed ? (
        <>
          <p className="mt-2 text-sm text-gray-700">
            구매자가 확인해서 거래가 확정됐어요. 확정된 거래는 상태를 바꿀 수 없어요.
          </p>
          <RateDealBox listing={listing} userId={userId} />
        </>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="거래 상태 바꾸기">
            <Button
              variant={listing.status === 'available' ? 'primary' : 'secondary'}
              aria-pressed={listing.status === 'available'}
              disabled={busy || listing.status === 'available'}
              onClick={makeAvailable}
              className="px-2 text-sm"
            >
              {STATUS_LABELS.available}
            </Button>
            <Button
              variant={listing.status === 'reserved' ? 'primary' : 'secondary'}
              aria-pressed={listing.status === 'reserved'}
              disabled={busy}
              onClick={() => openPicker('reserve')}
              className="px-2 text-sm"
            >
              {STATUS_LABELS.reserved}
            </Button>
            <Button
              variant={listing.status === 'completed' ? 'primary' : 'secondary'}
              aria-pressed={listing.status === 'completed'}
              disabled={busy}
              onClick={() => openPicker('complete')}
              className="px-2 text-sm"
            >
              {STATUS_LABELS.completed}
            </Button>
          </div>

          {listing.status === 'completed' && (
            <p className="mt-3 text-sm text-gray-700">
              {buyerName ? `${buyerName} 님` : '구매자'}의 확인을 기다리고 있어요.
              확인 전까지는 상태나 구매자를 바꿀 수 있어요.
            </p>
          )}

          {listing.status === 'reserved' && (
            <p className="mt-3 text-sm text-gray-700">
              {buyerId
                ? `${buyerName ? `${buyerName} 님` : '고른 사람'}에게 예약해 두었어요.`
                : '예약 상대는 정하지 않았어요.'}
              {' '}“예약중”을 다시 누르면 바꿀 수 있어요.
            </p>
          )}

          {candidates && (
            <div className="mt-4 rounded-xl border border-gray-200 p-3">
              <p className="text-sm font-semibold">{picking === 'reserve' ? '누구에게 예약하나요?' : '누구와 거래했나요?'}</p>
              {candidates.length === 0 && (
                <p className="mt-2 text-sm text-gray-600">
                  {picking === 'reserve'
                    ? '아직 댓글을 단 사람이 없어요. 상대를 정하지 않고 예약중으로 바꿀 수 있어요.'
                    : '아직 댓글을 단 사람이 없어요. 이 글에 댓글을 단 사람만 구매자로 선택할 수 있어요.'}
                </p>
              )}
              {(candidates.length > 0 || picking === 'reserve') && (
                <ul className="mt-2 space-y-1">
                  {picking === 'reserve' && (
                    <li>
                      <label className="flex min-h-11 items-center gap-3 text-sm">
                        <input
                          type="radio"
                          name="buyer"
                          value=""
                          checked={pickedId === ''}
                          onChange={() => setPickedId('')}
                          className="h-5 w-5 accent-brand"
                        />
                        정하지 않음
                      </label>
                    </li>
                  )}
                  {candidates.map((person) => (
                    <li key={person.id}>
                      <label className="flex min-h-11 items-center gap-3 text-sm">
                        <input
                          type="radio"
                          name="buyer"
                          value={person.id}
                          checked={pickedId === person.id}
                          onChange={() => setPickedId(person.id)}
                          className="h-5 w-5 accent-brand"
                        />
                        {person.nickname || '닉네임 없음'}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => setCandidates(null)}>닫기</Button>
                {picking === 'reserve' ? (
                  <Button disabled={busy} onClick={reserve}>{busy ? '저장 중…' : '예약중으로'}</Button>
                ) : (
                  <Button disabled={busy || candidates.length === 0 || !pickedId} onClick={complete}>
                    {busy ? '저장 중…' : '거래완료'}
                  </Button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  )
}
