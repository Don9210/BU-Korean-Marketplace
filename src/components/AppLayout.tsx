import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth-context'
import { DEALS_CHANGED_EVENT } from '../lib/deals'
import { countPendingDeals } from '../lib/ratings'
import { IconHome, IconPlusCircle, IconUser } from './icons'
import Credits from './Credits'
import SetupBanner from './SetupBanner'
import SignOutButton from './SignOutButton'

// 화면 아래 메뉴 3개
const TABS = [
  { to: '/', label: '홈', end: true, Icon: IconHome },
  { to: '/listings/new', label: '글쓰기', end: false, Icon: IconPlusCircle },
  { to: '/me', label: '내 활동', end: false, Icon: IconUser },
]

/**
 * 내가 확인할 거래 + 평가할 거래의 개수. 메뉴의 "내 활동"에 숫자로 붙여, 들어가 보지 않아도 할 일이 보이게 한다.
 * 화면을 옮길 때와 거래 확인·평가를 마쳤을 때 다시 센다. 세지 못하면 숫자를 붙이지 않는다.
 */
function usePendingCount() {
  const { session } = useAuth()
  const userId = session?.user.id
  const { pathname } = useLocation()
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!userId) return
    let active = true
    const load = () => {
      void countPendingDeals(userId).then((value) => {
        if (active) setCount(value)
      }).catch(() => { /* 숫자만 안 보인다 */ })
    }
    load()
    window.addEventListener(DEALS_CHANGED_EVENT, load)
    return () => {
      active = false
      window.removeEventListener(DEALS_CHANGED_EVENT, load)
    }
  }, [userId, pathname])

  return count
}

/** 메뉴 "내 활동"에 붙는 빨간 숫자 */
function PendingBadge({ count }: { count: number }) {
  if (count < 1) return null
  return (
    <span className="ml-1 inline-flex min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold leading-4 text-white">
      <span className="sr-only">할 일 </span>{count > 9 ? '9+' : count}<span className="sr-only">개</span>
    </span>
  )
}

/**
 * 로그인 후 화면의 틀: 위 제목 줄 + 가운데 내용 + 메뉴.
 * 폰에서는 폰 너비 + 아래 메뉴, 넓은 화면(PC·태블릿, 768px 이상 = md:)에서는 넓은 너비 + 위 메뉴.
 */
export default function AppLayout() {
  const pending = usePendingCount()
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col bg-white md:max-w-5xl">
      <SetupBanner />
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-2 border-b border-gray-100 bg-white/95 px-4 py-2 backdrop-blur md:px-6">
        {/* 로고: 주아체 */}
        <Link to="/" className="shrink-0 py-2 font-display text-[22px] leading-none text-brand">BU 한인 중고거래</Link>
        {/* 넓은 화면용 위 메뉴 */}
        <nav aria-label="메뉴" className="mr-auto ml-8 hidden gap-1 md:flex">
          {TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.end}
              className={({ isActive }) =>
                `flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold ${
                  isActive ? 'bg-red-50 text-brand' : 'text-gray-600 hover:bg-gray-100'
                }`
              }
            >
              <tab.Icon className="h-4 w-4" />
              {tab.label}
              {tab.to === '/me' && <PendingBadge count={pending} />}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Link
            to="/profile/edit"
            className="flex min-h-10 items-center rounded-full px-3 text-[13px] font-medium text-gray-600 hover:bg-gray-100 active:bg-gray-200"
          >
            프로필 수정
          </Link>
          <SignOutButton />
        </div>
      </header>

      {/* 각 화면(pages/)이 이 자리에 들어온다 */}
      <main className="flex flex-1 flex-col pb-20 md:pb-8">
        <div className="flex-1">
          <Outlet />
        </div>
        <Credits feedbackLink />
      </main>

      {/* 폰용 아래 메뉴: 아이콘 + 글자 */}
      <nav aria-label="메뉴" className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md border-t border-gray-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold ${
                isActive ? 'text-brand' : 'text-gray-400'
              }`
            }
          >
            <tab.Icon className="h-6 w-6" />
            <span>{tab.label}{tab.to === '/me' && <PendingBadge count={pending} />}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
