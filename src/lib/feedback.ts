import { supabase } from './supabase'

// 사용자 의견 보내기. (supabase/schema.sql 1-7, 4-6, 5-7)
// 보내기만 한다. 보낸 의견은 운영자가 Supabase 대시보드에서 읽는다.

export const FEEDBACK_KINDS = ['불편한 점', '있었으면 하는 기능', '기타'] as const
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]
export const FEEDBACK_MAX = 1000

export async function sendFeedback(userId: string, kind: FeedbackKind, body: string): Promise<void> {
  const text = body.trim()
  const length = Array.from(text).length
  if (length < 1) throw new Error('의견을 적어 주세요.')
  if (length > FEEDBACK_MAX) throw new Error(`의견은 ${FEEDBACK_MAX.toLocaleString()}자까지 쓸 수 있어요.`)
  // 읽기 권한이 없는 표라서 저장한 줄을 돌려받지 않는다 (.select() 를 붙이면 실패한다)
  const { error } = await supabase.from('feedback').insert({ user_id: userId, kind, body: text })
  if (error) {
    if (error.code === 'P0001') throw new Error(error.message) // DB 가 보낸 한글 안내 (하루 10개까지)
    throw new Error('의견을 보내지 못했어요. 다시 시도해 주세요.')
  }
}
