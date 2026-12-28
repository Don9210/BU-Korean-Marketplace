import { useEffect } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth-context'
import SignOutButton from './SignOutButton'
import Button from './Button'

// 로그인하지 않은 채로 글 주소(알림 메일의 링크 등)를 열면, 로그인이 끝난 뒤 그 글로 돌아가게 주소를 기억해 둔다.
// 이 탭 안에서만 기억한다(sessionStorage). 글 주소(/listings/…)만 기억하고, 다른 사이트 주소는 넣을 수 없다.
const RETURN_KEY = 'bu-market:return-to'

function readReturnTo(): string | null {
  try {
    const path = sessionStorage.getItem(RETURN_KEY)
    return path && /^\/listings\/[0-9a-f-]{36}$/.test(path) ? path : null
  } catch {
    return null
  }
}

/** 로그인 화면으로 보내면서, 돌아올 글 주소를 적어 둔다. */
function ToLogin({ from }: { from: string }) {
  useEffect(() => {
    try {
      if (/^\/listings\/[0-9a-f-]{36}$/.test(from)) sessionStorage.setItem(RETURN_KEY, from)
    } catch { /* 저장하지 못하면 로그인 뒤 홈으로 간다 */ }
  }, [from])
  return <Navigate to="/login" replace />
}

/** 로그인과 닉네임 설정이 끝난 화면에 도착하면 기억해 둔 주소를 지운다. */
function Member() {
  useEffect(() => {
    try { sessionStorage.removeItem(RETURN_KEY) } catch { /* 지우지 못해도 화면은 그대로 쓴다 */ }
  }, [])
  return <Outlet />
}

/** DB의 RLS는 별도로 권한을 검사한다. 이 컴포넌트는 화면 이동을 맡는다. */
export default function AuthGuard({ mode }: { mode: 'guest' | 'profile' | 'member' }) {
  const { session, profile, loading, error, retry } = useAuth()
  const location = useLocation()

  if (loading) {
    return <p role="status" className="mx-auto max-w-md bg-white p-6 text-gray-600">로그인 상태를 확인하고 있어요…</p>
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md space-y-4 bg-white p-6">
        <p role="alert" className="text-sm text-red-700">{error}</p>
        <Button onClick={retry}>다시 시도</Button>
        {session && <SignOutButton />}
      </div>
    )
  }

  if (!session) return mode === 'guest' ? <Outlet /> : <ToLogin from={location.pathname} />
  if (!profile?.nickname?.trim()) return mode === 'profile' ? <Outlet /> : <Navigate to="/profile-setup" replace />
  // 로그인(또는 닉네임 설정)을 막 마쳤다면 기억해 둔 글로, 없으면 홈으로 보낸다.
  return mode === 'member' ? <Member /> : <Navigate to={readReturnTo() ?? '/'} replace />
}
