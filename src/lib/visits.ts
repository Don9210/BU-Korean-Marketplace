import { useEffect } from 'react'
import { isSupabaseReady, supabase } from './supabase'

// 방문 기록. (supabase/schema.sql 7번: daily_visits 표, record_visit 함수)
// "이 회원이 오늘 앱을 열었다"만 알린다. 본 글·검색어·IP 는 보내지 않는다.
// 누구인지, 몇 번째 방문인지는 DB 가 정한다.

const LAST_CALL_KEY = 'bu-market:last-visit-call'
const CALL_GAP_MS = 5 * 60 * 1000

// 브라우저 저장소를 못 쓰는 환경(일부 비공개 모드)에서는 이 값으로만 간격을 지킨다.
let lastCall = ''

/** 이 회원으로 5분 안에 부른 적이 있으면 false. 없으면 지금 시각을 적고 true. 탭을 여러 개 열어도 함께 센다. */
function claimCall(userId: string): boolean {
  try { lastCall = localStorage.getItem(LAST_CALL_KEY) ?? lastCall } catch { /* 메모리 값으로 이어 간다 */ }
  const [lastUserId, lastTime] = lastCall.split('|')
  const passed = Date.now() - Number(lastTime)
  // passed 가 음수면 기기 시계가 뒤로 바뀐 것이다. 계속 막히지 않게 다시 부른다.
  if (lastUserId === userId && passed >= 0 && passed < CALL_GAP_MS) return false

  lastCall = `${userId}|${Date.now()}`
  try { localStorage.setItem(LAST_CALL_KEY, lastCall) } catch { /* 메모리 값으로 이어 간다 */ }
  return true
}

async function recordVisit(userId: string): Promise<void> {
  if (!isSupabaseReady || document.visibilityState !== 'visible' || !claimCall(userId)) return
  try {
    await supabase.rpc('record_visit')
  } catch { /* 방문 기록은 실패해도 앱 사용에 영향이 없다. 조용히 넘어간다 */ }
}

/** 로그인한 상태로 앱을 열 때와, 다른 탭·앱에서 돌아올 때 방문을 기록한다. */
export function useRecordVisit(userId: string | undefined): void {
  useEffect(() => {
    if (!userId) return
    const onVisible = () => { void recordVisit(userId) }
    onVisible()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [userId])
}
