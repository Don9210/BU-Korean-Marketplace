import { useCallback, useMemo, useState, type ComponentType, type SVGProps } from 'react'
import DealsToConfirm from '../components/DealsToConfirm'
import DealsToRate from '../components/DealsToRate'
import FeedbackSection from '../components/FeedbackSection'
import { IconChat, IconCheckCircle, IconHeart, IconStar, IconTag } from '../components/icons'
import MyCommentedListings from '../components/MyCommentedListings'
import MyFavoriteListings from '../components/MyFavoriteListings'
import MyListings from '../components/MyListings'
import MyProfileCard from '../components/MyProfileCard'

// 화면 7 · 내 활동 — 기능 5, 6 (+ 기능 4 내가 댓글 단 글, 관심 목록)
// 맨 위 "한눈에 보기" 칸 5개가 아래 5구역의 개수를 보여 주고, 누르면 그 구역으로 내려간다.

type SectionId = 'confirm' | 'rate' | 'selling' | 'commented' | 'favorite'

const SECTIONS: {
  id: SectionId
  label: string
  Icon: ComponentType<SVGProps<SVGSVGElement>>
  /** 0보다 크면 "할 일"이라 빨간색으로 강조한다 */
  todo: boolean
}[] = [
  { id: 'confirm', label: '확인 대기', Icon: IconCheckCircle, todo: true },
  { id: 'rate', label: '평가 대기', Icon: IconStar, todo: true },
  { id: 'selling', label: '내 판매 글', Icon: IconTag, todo: false },
  { id: 'commented', label: '댓글 단 글', Icon: IconChat, todo: false },
  { id: 'favorite', label: '관심', Icon: IconHeart, todo: false },
]

export default function MyActivityPage() {
  // 거래를 확인하면 +1. 내 프로필(완료 횟수)과 평가할 거래 목록이 이 값을 보고 새로 고친다.
  const [confirmedCount, setConfirmedCount] = useState(0)
  // 각 구역이 불러온 개수. null = 아직 불러오는 중
  const [counts, setCounts] = useState<Record<SectionId, number | null>>({
    confirm: null, rate: null, selling: null, commented: null, favorite: null,
  })

  const report = useCallback((id: SectionId, count: number) => {
    setCounts((current) => (current[id] === count ? current : { ...current, [id]: count }))
  }, [])
  // 구역마다 바뀌지 않는 함수를 하나씩 넘겨서, 개수가 바뀔 때만 다시 알려 오게 한다.
  const onCount = useMemo(() => ({
    confirm: (count: number) => report('confirm', count),
    rate: (count: number) => report('rate', count),
    selling: (count: number) => report('selling', count),
    commented: (count: number) => report('commented', count),
    favorite: (count: number) => report('favorite', count),
  }), [report])

  function scrollTo(id: SectionId) {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <MyProfileCard refreshKey={confirmedCount} />

      {/* 평가 유도: 평가할 거래가 남아 있는 동안 맨 위에 계속 보인다 */}
      {(counts.rate ?? 0) > 0 && (
        <button
          type="button"
          onClick={() => scrollTo('rate')}
          className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-left active:bg-red-100 md:mx-6 md:w-[calc(100%-3rem)]"
        >
          <IconStar className="h-5 w-5 shrink-0 text-brand" />
          <span className="min-w-0 flex-1 text-sm font-semibold text-gray-900">
            평가를 기다리는 거래가 {counts.rate}건 있어요. 상대를 평가해 주세요.
          </span>
          <span className="shrink-0 text-sm font-semibold text-brand">평가하기 ›</span>
        </button>
      )}

      {/* 한눈에 보기: 5구역 개수. 폰에서는 칸이 좁아 간격과 글자를 조금 줄인다 */}
      <nav aria-label="내 활동 한눈에 보기" className="grid grid-cols-5 gap-1 border-b border-gray-100 px-4 py-4 md:gap-2 md:px-6">
        {SECTIONS.map(({ id, label, Icon, todo }) => {
          const count = counts[id]
          const urgent = todo && (count ?? 0) > 0
          return (
            <button
              key={id}
              type="button"
              onClick={() => scrollTo(id)}
              aria-label={`${label} ${count ?? '불러오는 중'}${count === null ? '' : '개'}, 그 구역으로 이동`}
              className={`flex flex-col items-center gap-1 rounded-2xl px-0.5 py-3 transition-colors ${
                urgent ? 'bg-red-50 active:bg-red-100' : 'bg-gray-50 active:bg-gray-100'
              }`}
            >
              <Icon className={`h-6 w-6 ${urgent ? 'text-brand' : 'text-gray-500'}`} />
              <span className={`text-xl font-bold leading-none ${urgent ? 'text-brand' : 'text-gray-900'}`}>
                {count ?? '–'}
              </span>
              <span className="whitespace-nowrap text-[11px] text-gray-600 md:text-xs">{label}</span>
            </button>
          )
        })}
      </nav>

      {/* 넓은 화면에서는 묶음을 2칸으로 나란히 둔다 */}
      <div className="md:grid md:grid-cols-2 md:items-start md:[&>*:nth-child(odd)]:border-r md:[&>*:nth-child(odd)]:border-gray-100">
        <DealsToConfirm id="confirm" onCount={onCount.confirm} onConfirmed={() => {
          setConfirmedCount((count) => count + 1)
          // 평가 유도: 거래를 확인하면 바로 평가할 거래 구역으로 내려간다
          window.setTimeout(() => scrollTo('rate'), 300)
        }} />
        <DealsToRate id="rate" onCount={onCount.rate} refreshKey={confirmedCount} />
        <MyListings id="selling" onCount={onCount.selling} />
        <MyCommentedListings id="commented" onCount={onCount.commented} />{/* 기능 4 */}
        <MyFavoriteListings id="favorite" onCount={onCount.favorite} />
      </div>

      <FeedbackSection />
    </>
  )
}
