import { useEffect, useState, type FormEvent } from 'react'
import { REPORT_DETAIL_MAX, REPORT_REASONS, hasReported, reportListing, type ReportReason } from '../lib/reports'

/**
 * 글 신고. 상세 화면 맨 아래에 작게 두고, 판매자가 아닌 사람에게만 보여 준다.
 * "신고"를 누르면 사유를 고르는 칸이 펼쳐진다. 한 글은 한 번만 신고할 수 있다.
 */
export default function ReportButton({ listingId, userId }: { listingId: string; userId: string }) {
  // null = 아직 불러오는 중이거나 불러오지 못함 (DB 에 신고 표가 아직 없을 때 포함) → 숨긴다
  const [reported, setReported] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReason | ''>('')
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    if (!reason) { setError('신고 사유를 골라 주세요.'); return }
    setSending(true)
    setError('')
    try {
      await reportListing(listingId, userId, reason, detail)
      setReported(true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '신고를 보내지 못했어요. 다시 시도해 주세요.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section aria-label="글 신고" className="border-t border-gray-200 p-4">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-xs text-gray-500 underline">
          이 글 신고하기
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <fieldset disabled={sending} className="space-y-1">
            <legend className="text-sm font-semibold text-gray-900">신고 사유</legend>
            {REPORT_REASONS.map((value) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
                <input type="radio" name="report-reason" value={value} checked={reason === value}
                  onChange={() => setReason(value)} className="h-4 w-4 accent-brand" />
                {value}
              </label>
            ))}
          </fieldset>
          <label className="block text-sm font-semibold text-gray-900">설명 <span className="font-normal text-gray-500">· 선택</span>
            <textarea value={detail} onChange={(event) => setDetail(event.target.value)} rows={3} maxLength={REPORT_DETAIL_MAX} disabled={sending}
              className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-base font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              placeholder="어떤 점이 문제인지 적어 주세요." />
          </label>
          <p className="text-xs text-gray-500">신고한 사람은 판매자에게 보이지 않아요. 한 글은 한 번만 신고할 수 있어요.</p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={sending}
              className="min-h-11 flex-1 rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-60">
              {sending ? '보내는 중…' : '신고 보내기'}
            </button>
            <button type="button" disabled={sending} onClick={() => { setOpen(false); setError('') }}
              className="min-h-11 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-800">
              취소
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
