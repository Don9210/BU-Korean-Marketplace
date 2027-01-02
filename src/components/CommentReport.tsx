import { useId, useState } from 'react'
import ReportForm from './ReportForm'

interface Props {
  listingId: string
  commentId: string
  /** 댓글을 쓴 사람 */
  authorId: string
  authorName: string
  /** 지금 로그인한 사람 */
  userId: string
  /** 내가 이 댓글을 이미 신고했는지 */
  commentReported: boolean
  /** 내가 이미 신고한 계정들. null = 불러오지 못함 (DB 에 칸이 아직 없을 때 포함) → 댓글 신고만 보여 준다 */
  reportedUsers: Set<string> | null
  open: boolean
  onOpen: () => void
  onClose: () => void
  onCommentReported: () => void
  onUserReported: (targetId: string) => void
}

type Target = 'comment' | 'user'

/**
 * 남이 쓴 댓글 아래의 "신고". 버튼은 하나이고, 누른 뒤에 "이 댓글"과 "이 사용자" 중 무엇을 신고할지 고른다.
 * (버튼을 둘로 나누면 댓글마다 신고가 두 개씩 붙어 헷갈린다. 2027-01-02)
 */
export default function CommentReport({
  listingId, commentId, authorId, authorName, userId, commentReported, reportedUsers,
  open, onOpen, onClose, onCommentReported, onUserReported,
}: Props) {
  const name = useId()
  const userReported = reportedUsers?.has(authorId) ?? false
  const canComment = !commentReported
  const canUser = reportedUsers !== null && !userReported
  const [picked, setPicked] = useState<Target>('comment')
  // 고른 쪽을 이미 신고했으면 남은 쪽으로 넘어간다
  const target: Target = picked === 'comment' ? (canComment ? 'comment' : 'user') : (canUser ? 'user' : 'comment')

  const status = commentReported && userReported ? '이 댓글과 사용자를 신고했어요. 운영자가 확인할게요.'
    : commentReported ? '신고한 댓글이에요. 운영자가 확인할게요.'
    : userReported ? '신고한 사용자예요.' : ''

  if (!canComment && !canUser) return <p className="px-1 text-xs text-gray-500">{status}</p>

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-x-2">
        <button type="button" onClick={onOpen} className="min-h-8 px-1 text-xs text-gray-500 underline">신고</button>
        {status && <p className="text-xs text-gray-500">{status}</p>}
      </div>
    )
  }

  return (
    <div className="mt-2 w-full rounded-lg border border-gray-200 p-3">
      {/* DB 에 계정 신고 칸이 아직 없으면 고르는 칸 없이 댓글 신고만 한다 */}
      {reportedUsers !== null && (
        <fieldset className="mb-3 space-y-1">
          <legend className="text-sm font-semibold text-gray-900">무엇을 신고하나요?</legend>
          <label className={`flex min-h-11 items-center gap-2 text-sm ${canComment ? 'text-gray-800' : 'text-gray-400'}`}>
            <input type="radio" name={name} checked={target === 'comment'} disabled={!canComment}
              onChange={() => setPicked('comment')} className="h-4 w-4 accent-brand" />
            이 댓글{!canComment && ' · 이미 신고함'}
          </label>
          <label className={`flex min-h-11 items-center gap-2 text-sm ${canUser ? 'text-gray-800' : 'text-gray-400'}`}>
            <input type="radio" name={name} checked={target === 'user'} disabled={!canUser}
              onChange={() => setPicked('user')} className="h-4 w-4 accent-brand" />
            <span className="min-w-0 break-words">이 사용자 ({authorName}){!canUser && ' · 이미 신고함'}</span>
          </label>
        </fieldset>
      )}
      {/* 대상이 바뀌면 사유 목록이 달라지므로 칸을 새로 그린다 */}
      {target === 'comment' ? (
        <ReportForm key="comment" listingId={listingId} userId={userId} commentId={commentId}
          onDone={() => { onCommentReported(); onClose() }} onCancel={onClose} />
      ) : (
        <ReportForm key="user" reportedUserId={authorId} userId={userId}
          onDone={() => { onUserReported(authorId); onClose() }} onCancel={onClose} />
      )}
    </div>
  )
}
