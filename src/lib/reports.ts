import { supabase } from './supabase'

// 신고에 필요한 DB 요청 모음. (supabase/schema.sql 1-6, 4-5, 5-6)
// 글 신고와 댓글 신고 두 가지가 있다. 한 사람이 같은 글·같은 댓글을 한 번만 신고할 수 있다.
//   · 글: 서로 다른 3명이 신고하면 DB 가 그 글을 내린다.
//   · 댓글: 자동으로 일어나는 일은 없고 운영자가 확인한다.
// 누가 신고했는지는 본인과 운영자(대시보드)만 볼 수 있다.

export const REPORT_REASONS = ['사기 의심', '금지 품목', '부적절한 내용', '기타'] as const
export type ReportReason = (typeof REPORT_REASONS)[number]
export const REPORT_DETAIL_MAX = 300

/** 내가 이 글을 이미 신고했는지 (댓글 신고는 세지 않는다) */
export async function hasReported(listingId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('reports').select('id')
    .eq('listing_id', listingId).eq('reporter_id', userId).is('comment_id', null).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

/** 이 글에서 내가 이미 신고한 댓글들의 id */
export async function loadReportedCommentIds(listingId: string, userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('reports').select('comment_id')
    .eq('listing_id', listingId).eq('reporter_id', userId).not('comment_id', 'is', null)
  if (error) throw error
  return new Set((data as { comment_id: string }[]).map((row) => row.comment_id))
}

/** 글(commentId 없음) 또는 댓글(commentId 있음)을 신고한다. 이미 신고했으면 아무 일도 일어나지 않는다. */
export async function sendReport(
  listingId: string, userId: string, reason: ReportReason, detail: string, commentId: string | null = null,
): Promise<void> {
  const text = detail.trim()
  if (Array.from(text).length > REPORT_DETAIL_MAX) throw new Error(`설명은 ${REPORT_DETAIL_MAX}자까지 쓸 수 있어요.`)
  const { error } = await supabase.from('reports')
    .insert({ listing_id: listingId, reporter_id: userId, comment_id: commentId, reason, detail: text })
  // 23505 = 이미 신고함. 원하는 결과와 같으니 성공으로 본다.
  if (error && error.code !== '23505') throw new Error('신고를 보내지 못했어요. 다시 시도해 주세요.')
}
