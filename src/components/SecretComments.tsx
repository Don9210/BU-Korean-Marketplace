import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  COMMENT_MAX_LENGTH, addComment, isPublic, lastActivity, loadThreads, type CommentThread,
} from '../lib/comments'
import type { Person } from '../lib/deals'
import { loadReportedCommentIds } from '../lib/reports'
import type { Comment, Listing } from '../lib/types'
import Avatar from './Avatar'
import Button from './Button'
import CommentReport from './CommentReport'

interface Props {
  listing: Listing
  /** 지금 로그인한 사람 */
  userId: string
  /** 내가 이미 신고한 계정들. null 이면 댓글 "신고"에서 사용자를 고를 수 없다 */
  reportedUsers: Set<string> | null
  onUserReported: (targetId: string) => void
}

/** 새 댓글을 자동으로 확인하는 간격. 실시간 채팅이 아니라, 열어 둔 화면을 가끔 새로 고치는 정도다. */
const AUTO_REFRESH_MS = 10_000

/** 댓글 시각: "11월 20일 오후 2:03" */
function formatTime(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

/**
 * 기능 4 · 댓글(비밀댓글 + 공개 댓글). 상세 화면 아래에 붙는다.
 * - 비밀댓글: 판매자와 댓글 쓴 사람만 본다. 한 사람당 비밀 대화는 하나이고, 그 안에서 답글로 이어 간다.
 * - 공개 댓글: 로그인한 모두가 본다. 답글은 판매자와 그 댓글을 쓴 사람만 단다. 여러 개 쓸 수 있다.
 * - 판매자: 모든 대화가 보이고 각 대화에 답글을 단다. (자기 글에 새 댓글은 쓰지 않는다)
 * - 새 댓글을 쓸 때 비밀/공개를 고른다. 처음 골라져 있는 쪽은 비밀이다. 답글은 원 댓글을 따라간다.
 * 볼 수 있는 댓글은 DB 접근 규칙(RLS)이 걸러서 보내 준다.
 * 화면을 열어 둔 동안 10초마다 새 댓글을 자동으로 확인한다. ("새 댓글 확인"을 누르면 바로 확인)
 */
export default function SecretComments({ listing, userId, reportedUsers, onUserReported }: Props) {
  const isSeller = userId === listing.seller_id
  const [threads, setThreads] = useState<CommentThread[] | null>(null)
  const [people, setPeople] = useState<Map<string, Person>>(new Map())
  const [loadError, setLoadError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [reload, setReload] = useState(0)
  /** 내가 댓글을 보낼 때마다 1씩 늘린다. 보내기 전에 출발한 자동 확인 결과는 낡았으므로 버린다. */
  const sentCount = useRef(0)
  // 내가 이미 신고한 댓글들. null = 불러오지 못함 (DB 에 신고 표가 아직 없을 때 포함) → 신고 버튼을 숨긴다
  const [reportedIds, setReportedIds] = useState<Set<string> | null>(null)
  /** 지금 신고 칸이 펼쳐져 있는 댓글 */
  const [reportingId, setReportingId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void loadReportedCommentIds(listing.id, userId).then((ids) => {
      if (active) setReportedIds(ids)
    }).catch(() => { /* 신고 버튼만 숨긴다. 댓글 보기에는 지장이 없다. */ })
    return () => { active = false }
  }, [listing.id, userId])

  useEffect(() => {
    let active = true
    // 불러오는 사이에 내가 댓글을 보냈다면 이 결과는 낡았다. 버리지 않으면 방금 보낸 댓글이 화면에서 사라진다.
    const sentBefore = sentCount.current
    void loadThreads(listing.id).then((data) => {
      if (!active) return
      setLoadError('')
      if (sentBefore !== sentCount.current) return
      setThreads(data.threads)
      setPeople(data.people)
      setLoadError('')
    }).catch(() => {
      if (active) setLoadError('댓글을 불러오지 못했어요. 다시 시도해 주세요.')
    }).finally(() => {
      if (active) setRefreshing(false)
    })
    return () => { active = false }
  }, [listing.id, reload])

  // 상대방이 단 댓글이 새로고침 없이도 보이도록, 화면을 보고 있는 동안 10초마다 다시 가져온다.
  // 다른 탭을 보고 있을 때는 쉬고, 이 탭으로 돌아오면 바로 한 번 확인한다.
  useEffect(() => {
    let active = true
    let running = false
    async function check() {
      if (running || document.visibilityState !== 'visible') return
      running = true
      const sentBefore = sentCount.current
      try {
        const data = await loadThreads(listing.id)
        if (active && sentBefore === sentCount.current) {
          setThreads(data.threads)
          setPeople(data.people)
          setLoadError('')
        }
      } catch {
        // 자동 확인은 실패해도 조용히 넘어간다. 화면은 그대로 두고 다음 차례에 다시 시도한다.
      } finally {
        running = false
      }
    }
    const timer = window.setInterval(() => void check(), AUTO_REFRESH_MS)
    const onVisible = () => void check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [listing.id])

  function refresh() {
    if (refreshing) return
    setRefreshing(true)
    setReload((count) => count + 1)
  }

  /** 방금 보낸 댓글을 화면에 바로 붙인다. 답글이면 그 대화에, 새 댓글이면 새 대화로. */
  function handleSent(comment: Comment) {
    sentCount.current += 1
    setThreads((current) => {
      const list = current ?? []
      // 자동 확인이 먼저 이 댓글을 가져왔다면 또 붙이지 않는다 (같은 댓글이 두 번 보이지 않게)
      if (list.some((thread) => thread.root.id === comment.id || thread.replies.some((reply) => reply.id === comment.id))) return list
      const next = comment.parent_id
        ? list.map((thread) => thread.root.id === comment.parent_id
          ? { ...thread, replies: [...thread.replies, comment] }
          : thread)
        : [{ root: comment, replies: [] }, ...list]
      return [...next].sort((a, b) => lastActivity(b) - lastActivity(a))
    })
  }

  const nameOf = (id: string) => people.get(id)?.nickname || '알 수 없음'
  /** 내 비밀 대화가 이미 있는지. 있으면 새 비밀댓글 대신 그 대화에서 답글로 이어 간다. */
  const hasSecretThread = (threads ?? []).some((thread) => !isPublic(thread.root) && thread.root.author_id === userId)

  return (
    <section aria-labelledby="comments-title" className="border-t border-gray-200 p-4">
      <div className="flex items-center justify-between">
        <h2 id="comments-title" className="text-lg text-gray-900">댓글</h2>
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing || threads === null}
          className="min-h-10 px-2 text-sm text-gray-600 underline disabled:opacity-50"
        >
          {refreshing ? '확인 중…' : '새 댓글 확인'}
        </button>
      </div>
      <p className="mt-1 text-xs text-gray-500">
        🔒 비밀댓글은 판매자와 댓글을 쓴 사람만 볼 수 있어요. 시간·장소 약속은 비밀댓글로 정해요. 공개 댓글은 모든 사람이 볼 수 있어요.
      </p>

      {threads === null ? (
        loadError ? (
          <div className="mt-4 space-y-3">
            <p role="alert" className="text-sm text-red-700">{loadError}</p>
            <Button onClick={refresh} disabled={refreshing}>다시 시도</Button>
          </div>
        ) : (
          <p role="status" className="mt-4 text-sm text-gray-600">댓글을 불러오고 있어요…</p>
        )
      ) : (
        <>
          {loadError && <p role="alert" className="mt-3 text-sm text-red-700">{loadError}</p>}

          {threads.length === 0 && isSeller && (
            <p className="mt-4 text-sm text-gray-600">
              아직 댓글이 없어요. 구매 희망자가 댓글을 남기면 여기에 대화가 생겨요.
            </p>
          )}

          {threads.map((thread) => {
            const open = isPublic(thread.root)
            const rootMine = thread.root.author_id === userId
            const rootName = nameOf(thread.root.author_id)
            // 답글은 판매자와 그 댓글을 쓴 사람만 단다. (공개 댓글이어도 다른 사람은 읽기만 한다)
            const canReply = isSeller || rootMine
            return (
            <article key={thread.root.id} className="mt-4 rounded-xl border border-gray-200 p-3">
              <h3 className="mb-2 flex flex-wrap items-center gap-2 text-[15px] text-gray-900">
                <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${open ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>
                  {open ? '공개' : '🔒 비밀'}
                </span>
                {open
                  ? (rootMine ? '내 공개 댓글' : `${rootName} 님의 공개 댓글`)
                  : (isSeller ? `${rootName} 님과의 대화` : '판매자와의 대화')}
              </h3>
              <ol className="space-y-3">
                {[thread.root, ...thread.replies].map((comment) => {
                  const mine = comment.author_id === userId
                  const fromSeller = comment.author_id === listing.seller_id
                  return (
                    <li key={comment.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <p className="flex max-w-full items-center gap-1.5 text-xs text-gray-500">
                        {/* 댓글 쓴 사람의 프로필 사진 (없으면 닉네임 첫 글자 동그라미) */}
                        <Avatar userId={comment.author_id} nickname={people.get(comment.author_id)?.nickname}
                          avatarUrl={people.get(comment.author_id)?.avatar_url} avatarColor={people.get(comment.author_id)?.avatar_color} size="sm" />
                        <span className="min-w-0 break-words">
                          {mine ? '나' : `${nameOf(comment.author_id)}${fromSeller ? ' (판매자)' : ''}`} · {formatTime(comment.created_at)}
                        </span>
                      </p>
                      <p className={`mt-1 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                        mine ? 'bg-brand text-white' : 'bg-gray-100 text-gray-900'
                      }`}>
                        {comment.body}
                      </p>
                      {/* 남이 쓴 댓글만 신고할 수 있다. "신고" 하나를 누른 뒤 댓글과 사용자 중에서 고른다 */}
                      {!mine && reportedIds && (
                        <CommentReport
                          listingId={listing.id}
                          commentId={comment.id}
                          authorId={comment.author_id}
                          authorName={nameOf(comment.author_id)}
                          userId={userId}
                          commentReported={reportedIds.has(comment.id)}
                          reportedUsers={reportedUsers}
                          open={reportingId === comment.id}
                          onOpen={() => setReportingId(comment.id)}
                          onClose={() => setReportingId(null)}
                          onCommentReported={() => setReportedIds((current) => new Set(current ?? []).add(comment.id))}
                          onUserReported={onUserReported}
                        />
                      )}
                    </li>
                  )
                })}
              </ol>
              {canReply && (
                <CommentForm
                  listingId={listing.id}
                  userId={userId}
                  parentId={thread.root.id}
                  label={isSeller ? `${rootName} 님에게 답글` : '판매자에게 답글'}
                  placeholder={open
                    ? '답글 쓰기 (모든 사람이 볼 수 있어요)'
                    : isSeller ? `${rootName} 님에게 답글 쓰기` : '판매자에게 답글 쓰기'}
                  onSent={handleSent}
                />
              )}
            </article>
            )
          })}

          {/* 판매자가 아닌 사람은 새 댓글을 쓴다. 비밀 대화가 이미 있으면 새 댓글은 공개로만 쓰고, 비밀 이야기는 그 대화에서 이어 간다. */}
          {!isSeller && (
            listing.status === 'completed' ? (
              threads.length === 0 && <p className="mt-4 text-sm text-gray-600">거래가 끝난 글이라 새 댓글을 달 수 없어요.</p>
            ) : (
              <NewCommentForm listingId={listing.id} userId={userId} publicOnly={hasSecretThread} onSent={handleSent} />
            )
          )}
        </>
      )}
    </section>
  )
}

/** 새 댓글 쓰기: 비밀/공개를 고르고 쓴다. 처음 골라져 있는 쪽은 비밀이다. */
function NewCommentForm({ listingId, userId, publicOnly, onSent }: {
  listingId: string
  userId: string
  /** 내 비밀 대화가 이미 있으면 새 댓글은 공개로만 쓴다 */
  publicOnly: boolean
  onSent: (comment: Comment) => void
}) {
  const name = useId()
  const [choice, setChoice] = useState<'secret' | 'public'>('secret')
  const secret = !publicOnly && choice === 'secret'

  return (
    <div className="mt-4 rounded-xl bg-gray-50 p-3">
      <p className="text-sm font-semibold text-gray-900">새 댓글 쓰기</p>
      {publicOnly ? (
        <p className="mt-1 text-xs text-gray-600">공개 댓글로 올라가요. 비밀 이야기는 위의 “판매자와의 대화”에서 답글로 이어 가세요.</p>
      ) : (
        <div className="mt-1 flex gap-4" role="radiogroup" aria-label="댓글 공개 범위">
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
            <input type="radio" name={name} checked={choice === 'secret'} onChange={() => setChoice('secret')} className="h-4 w-4 accent-brand" />
            🔒 비밀
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-800">
            <input type="radio" name={name} checked={choice === 'public'} onChange={() => setChoice('public')} className="h-4 w-4 accent-brand" />
            공개
          </label>
        </div>
      )}
      <CommentForm
        listingId={listingId}
        userId={userId}
        parentId={null}
        secret={secret}
        label={secret ? '판매자에게 비밀댓글' : '공개 댓글'}
        placeholder={secret ? '댓글은 판매자와 나만 볼 수 있어요' : '모든 사람이 볼 수 있어요. 연락처나 약속은 비밀댓글로 남겨 주세요'}
        onSent={onSent}
      />
      {!secret && <p className="mt-1 text-xs text-gray-600">공개 댓글은 올린 뒤 비밀로 바꿀 수 없어요.</p>}
    </div>
  )
}

interface FormProps {
  listingId: string
  userId: string
  /** null = 새 댓글, 값이 있으면 그 원 댓글에 다는 답글 */
  parentId: string | null
  /** 새 댓글일 때만 쓴다. false 면 공개 댓글. 답글은 원 댓글을 따라간다 */
  secret?: boolean
  /** 화면 낭독기용 이름 */
  label: string
  placeholder: string
  onSent: (comment: Comment) => void
}

/** 댓글·답글 입력칸 하나 */
function CommentForm({ listingId, userId, parentId, secret = true, label, placeholder, onSent }: FormProps) {
  const inputId = useId()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const saved = await addComment(listingId, userId, text, parentId, secret)
      setText('')
      onSent(saved)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '댓글을 보내지 못했어요. 다시 시도해 주세요.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className={parentId ? 'mt-3' : ''}>
      <label htmlFor={inputId} className="sr-only">{label}</label>
      <div className="flex items-end gap-2">
        <textarea
          id={inputId}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={2}
          maxLength={COMMENT_MAX_LENGTH}
          placeholder={placeholder}
          disabled={busy}
          className="min-w-0 flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-gray-50"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="min-h-11 shrink-0 rounded-lg bg-brand px-4 text-sm font-semibold text-white active:bg-brand-dark disabled:opacity-50"
        >
          {busy ? '보내는 중' : '보내기'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </form>
  )
}
