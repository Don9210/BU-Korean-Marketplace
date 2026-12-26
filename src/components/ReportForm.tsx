import { useId, useState, type FormEvent } from 'react'
import { REPORT_DETAIL_MAX, REPORT_REASONS, sendReport, type ReportReason } from '../lib/reports'

interface Props {
  listingId: string
  userId: string
  /** 값이 있으면 그 댓글을, 없으면 글을 신고한다 */
  commentId?: string
  /** 신고가 저장됐을 때 */
  onDone: () => void
  onCancel: () => void
}

/** 신고 사유를 고르고 보내는 칸. 글 신고(ReportButton)와 댓글 신고(SecretComments)가 함께 쓴다. */
export default function ReportForm({ listingId, userId, commentId, onDone, onCancel }: Props) {
  const name = useId()
  const [reason, setReason] = useState<ReportReason | ''>('')
  const [detail, setDetail] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    if (!reason) { setError('신고 사유를 골라 주세요.'); return }
    setSending(true)
    setError('')
    try {
      await sendReport(listingId, userId, reason, detail, commentId ?? null)
      onDone()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '신고를 보내지 못했어요. 다시 시도해 주세요.')
      setSending(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <fieldset disabled={sending} className="space-y-1">
        <legend className="text-sm font-semibold text-gray-900">{commentId ? '댓글 신고 사유' : '신고 사유'}</legend>
        {REPORT_REASONS.map((value) => (
          <label key={value} className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
            <input type="radio" name={name} value={value} checked={reason === value}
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
      <p className="text-xs text-gray-500">
        {commentId
          ? '신고하면 이 댓글 내용이 운영자에게 전달돼요. 상대방에게는 신고한 사실이 보이지 않아요.'
          : '신고한 사람은 판매자에게 보이지 않아요. 한 글은 한 번만 신고할 수 있어요.'}
      </p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={sending}
          className="min-h-11 flex-1 rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-60">
          {sending ? '보내는 중…' : '신고 보내기'}
        </button>
        <button type="button" disabled={sending} onClick={onCancel}
          className="min-h-11 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-800">
          취소
        </button>
      </div>
    </form>
  )
}
