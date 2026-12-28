import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth-context'
import { FEEDBACK_KINDS, FEEDBACK_MAX, sendFeedback, type FeedbackKind } from '../lib/feedback'

/**
 * 내 활동 맨 아래의 "의견 보내기". 불편한 점이나 있었으면 하는 기능을 운영자에게 보낸다.
 * 화면 맨 아래 만든이 옆의 "의견 보내기" 링크(/me#feedback)로 오면 바로 펼쳐서 보여 준다.
 */
export default function FeedbackSection() {
  const { session } = useAuth()
  const userId = session?.user.id
  const { hash, key } = useLocation()
  const name = useId()
  const section = useRef<HTMLElement>(null)
  const [open, setOpen] = useState(hash === '#feedback')
  const [kind, setKind] = useState<FeedbackKind>('불편한 점')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  // 링크를 눌러 왔을 때: 펼치고 이 구역으로 내려간다. (이미 내 활동에 있을 때 눌러도 동작한다)
  useEffect(() => {
    if (hash !== '#feedback') return
    const timer = window.setTimeout(() => {
      setOpen(true)
      section.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [hash, key])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending || !userId) return
    if (!body.trim()) { setError('의견을 적어 주세요.'); return }
    setSending(true)
    setError('')
    try {
      await sendFeedback(userId, kind, body)
      setBody('')
      setSent(true)
      setOpen(false)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '의견을 보내지 못했어요. 다시 시도해 주세요.')
    } finally {
      setSending(false)
    }
  }

  return (
    <section ref={section} id="feedback" aria-labelledby="feedback-title" className="scroll-mt-20 border-t border-gray-100 p-4 md:p-6">
      <h2 id="feedback-title" className="text-base font-bold text-gray-900">의견 보내기</h2>
      <p className="mt-1 text-sm text-gray-600">쓰면서 불편했던 점이나 있었으면 하는 기능을 알려 주세요. 만든 팀이 직접 읽어요.</p>

      {sent && !open && <p role="status" className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">의견을 보냈어요. 고맙습니다!</p>}

      {!open ? (
        <button type="button" onClick={() => { setOpen(true); setSent(false) }}
          className="mt-3 min-h-11 rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-800 active:bg-gray-50">
          {sent ? '의견 하나 더 보내기' : '의견 쓰기'}
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3 md:max-w-xl">
          <fieldset disabled={sending}>
            <legend className="text-sm font-semibold text-gray-900">어떤 의견인가요?</legend>
            <div className="flex flex-wrap gap-x-4">
              {FEEDBACK_KINDS.map((value) => (
                <label key={value} className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
                  <input type="radio" name={name} value={value} checked={kind === value} onChange={() => setKind(value)} className="h-4 w-4 accent-brand" />
                  {value}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-semibold text-gray-900">내용
            <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} maxLength={FEEDBACK_MAX} disabled={sending}
              className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-base font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              placeholder="예: 검색할 때 가격 범위를 정할 수 있으면 좋겠어요." />
          </label>
          <p className="text-xs text-gray-500">
            보낸 의견은 만든 팀만 볼 수 있어요. 특정 글이나 댓글의 문제는 그 글의 “신고”를 이용해 주세요.
          </p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={sending} className="min-h-11 flex-1 rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white disabled:opacity-60">
              {sending ? '보내는 중…' : '의견 보내기'}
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
