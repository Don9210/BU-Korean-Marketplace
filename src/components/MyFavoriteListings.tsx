import { useEffect, useState } from 'react'
import ListingThumb from './ListingThumb'
import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth-context'
import { STATUS_LABELS, formatPrice } from '../lib/constants'
import { loadFavoriteListings } from '../lib/favorites'
import type { Listing } from '../lib/types'
import Button from './Button'
import { IconHeart } from './icons'

interface Props {
  /** 내 활동 "한눈에 보기"에서 이 구역으로 이동할 때 쓰는 id */
  id?: string
  /** 불러온 개수를 알려 준다. (내 활동 "한눈에 보기" 숫자) */
  onCount?: (count: number) => void
}

/** 내 활동의 "관심 목록": 내가 하트를 누른 글. 최근에 담은 순서. 누르면 그 글로 간다. */
export default function MyFavoriteListings({ id, onCount }: Props) {
  const { session } = useAuth()
  const userId = session?.user.id
  const [listings, setListings] = useState<Listing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (!userId) return
    let active = true
    void loadFavoriteListings(userId).then((rows) => {
      if (active) {
        setListings(rows)
        setError('')
      }
    }).catch(() => {
      if (active) setError('관심 목록을 불러오지 못했어요. 다시 시도해 주세요.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [userId, retry])

  useEffect(() => {
    if (!loading && !error) onCount?.(listings.length)
  }, [loading, error, listings.length, onCount])

  return (
    <section id={id} className="scroll-mt-20 border-b border-gray-100 p-4 md:px-6">
      <h2 className="flex items-center gap-2 text-lg text-gray-900"><IconHeart className="h-5 w-5 text-brand" />관심 목록</h2>
      {loading ? <p role="status" className="mt-4 text-sm text-gray-600">불러오고 있어요…</p> : error ? (
        <div className="mt-4 space-y-3">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <Button onClick={() => { setLoading(true); setError(''); setRetry((value) => value + 1) }}>다시 시도</Button>
        </div>
      ) : listings.length === 0 ? <p className="pt-2 text-sm text-gray-500">아직 관심에 담은 글이 없어요. 글에서 하트를 눌러 보세요.</p> : (
        <ul className="mt-3 divide-y divide-gray-100">
          {listings.map((listing) => (
            <li key={listing.id}>
              <Link
                to={`/listings/${listing.id}`}
                className={`flex items-center gap-3 py-4 ${listing.status === 'completed' ? 'opacity-60' : ''}`}
              >
                <ListingThumb url={listing.image_urls[0]} className="h-16 w-16 rounded-xl object-cover" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{listing.title}</p>
                  <p className="mt-1 text-sm">{formatPrice(listing.price)}</p>
                </div>
                <span className="text-xs text-gray-600">{STATUS_LABELS[listing.status]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
