import { useState } from 'react'
import ReportForm from './ReportForm'

interface Props {
  /** 신고할 사람 */
  targetId: string
  /** 지금 로그인한 사람 */
  userId: string
  /** 내가 이미 신고한 계정들. null = 불러오지 못함 (DB 에 칸이 아직 없을 때 포함) → 버튼을 숨긴다 */
  reportedUsers: Set<string> | null
  onReported: (targetId: string) => void
}

/**
 * 계정(사용자) 신고. 상세 화면의 판매자 정보 아래에 작게 둔다. 내 계정에는 보이지 않는다.
 * 글 신고("이 글 신고하기")와 헷갈리지 않게 "이 사용자 신고"라고 쓴다.
 * 댓글 쓴 사람은 댓글 아래 "신고"에서 고른다 (CommentReport).
 * 한 계정은 한 번만 신고할 수 있고, 자동으로 일어나는 일은 없다(운영자가 확인).
 */
export default function UserReportButton({ targetId, userId, reportedUsers, onReported }: Props) {
  const [open, setOpen] = useState(false)
  if (!reportedUsers || targetId === userId) return null
  if (reportedUsers.has(targetId)) return <p className="px-1 text-xs text-gray-500">신고한 사용자예요.</p>
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-8 px-1 text-xs text-gray-500 underline">
        이 사용자 신고
      </button>
    )
  }
  return (
    <div className="mt-2 w-full rounded-lg border border-gray-200 p-3">
      <ReportForm reportedUserId={targetId} userId={userId} onDone={() => onReported(targetId)} onCancel={() => setOpen(false)} />
    </div>
  )
}
