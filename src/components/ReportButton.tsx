import { useEffect, useState } from 'react'
import { hasReported } from '../lib/reports'
import ReportForm from './ReportForm'

/**
 * 글 신고. 상세 화면 맨 아래에 작게 두고, 판매자가 아닌 사람에게만 보여 준다.
 * "이 글 신고하기"를 누르면 사유를 고르는 칸이 펼쳐진다. 한 글은 한 번만 신고할 수 있다.
 */
export default function ReportButton({ listingId, userId }: { listingId: string; userId: string }) {
  // null = 아직 불러오는 중이거나 불러오지 못함 (DB 에 신고 표가 아직 없을 때 포함) → 숨긴다
  const [reported, setReported] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let active = true
    void hasReported(listingId, userId).then((value) => {
      if (active) setReported(value)
    }).catch(() => { /* 숨긴 채로 둔다. 글 보기에는 지장이 없다. */ })
    return () => { active = false }
  }, [listingId, userId])

  if (reported === null) return null
  if (reported) {
    return <p className="border-t border-gray-200 p-4 text-xs text-gray-500">신고한 글이에요. 운영자가 확인할게요.</p>
  }

  return (
    <section aria-label="글 신고" className="border-t border-gray-200 p-4">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-xs text-gray-500 underline">
          이 글 신고하기
        </button>
      ) : (
        <ReportForm listingId={listingId} userId={userId} onDone={() => setReported(true)} onCancel={() => setOpen(false)} />
      )}
    </section>
  )
}
