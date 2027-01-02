import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import Avatar from '../components/Avatar'
import Button from '../components/Button'
import SignOutButton from '../components/SignOutButton'
import { useAuth } from '../lib/auth-context'
import { authErrorMessage, nicknameError } from '../lib/auth-helpers'
import { AVATAR_COLORS, colorNumberOf, inspectAvatarSource, makeAvatarImage, removeAvatarFile, uploadAvatar } from '../lib/avatar'

// 화면 3 · 프로필 설정(첫 로그인) + 프로필 수정. 닉네임, 프로필 사진(선택), 기본 이미지 색(선택)을 정한다.

/**
 * 저장했을 때의 프로필 사진: 그대로 두기 / 기본 이미지(사진 없음) / 새로 고른 사진.
 * 새 사진은 원본과 "보여 줄 위치"만 기억했다가, 저장할 때 한 번만 잘라서 올린다.
 *   axis: 남는 쪽('x' 좌우, 'y' 위아래, null 정사각형) / slack: 긴 변 ÷ 짧은 변 − 1 / position: 0(왼쪽·위) ~ 1(오른쪽·아래)
 */
type Photo = { kind: 'keep' } | { kind: 'none' }
  | { kind: 'new'; file: File; previewUrl: string; axis: 'x' | 'y' | null; slack: number; position: number }

/** 프로필 수정 화면 미리보기 동그라미의 크기(px). Avatar 의 xl(h-24 w-24)과 같다. */
const PREVIEW_SIDE = 96

export default function ProfileSetupPage({ editing = false }: { editing?: boolean }) {
  const { session, profile, saveProfile } = useAuth()
  const navigate = useNavigate()
  const userId = session?.user.id ?? ''
  const [nickname, setNickname] = useState(editing ? profile?.nickname ?? '' : '')
  const [photo, setPhoto] = useState<Photo>({ kind: 'keep' })
  // null = 색을 고르지 않음 → 사용자 id 로 자동으로 정한 색
  const [color, setColor] = useState<number | null>(profile?.avatar_color ?? null)
  const [error, setError] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [busy, setBusy] = useState(false)

  // 화면을 떠날 때 미리보기용 임시 주소를 정리한다
  const previewRef = useRef<string | null>(null)
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current) }, [])
  function changePhoto(next: Photo) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    previewRef.current = next.kind === 'new' ? next.previewUrl : null
    setPhoto(next)
    setPhotoError('')
  }

  const savedUrl = profile?.avatar_url ?? null
  const shownUrl = photo.kind === 'new' ? photo.previewUrl : photo.kind === 'keep' ? savedUrl : null
  const colorNumber = colorNumberOf(userId, color)

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = '' // 같은 사진을 다시 골라도 반응하게
    if (!file) return
    try {
      const { axis, slack } = await inspectAvatarSource(file)
      changePhoto({ kind: 'new', file, previewUrl: URL.createObjectURL(file), axis, slack, position: 0.5 })
    } catch (failure) {
      setPhotoError(failure instanceof Error ? failure.message : '사진을 읽지 못했어요. 다른 사진을 선택해 주세요.')
    }
  }

  /** 새로 고른 사진에서 보여 줄 위치를 바꾼다 (0 ~ 1) */
  function movePhoto(position: number) {
    setPhoto((current) => current.kind === 'new' ? { ...current, position: Math.min(1, Math.max(0, position)) } : current)
  }

  // 미리보기를 손가락(마우스)으로 끌어서 위치를 옮긴다
  const drag = useRef<{ start: number; position: number } | null>(null)
  const movable = photo.kind === 'new' && photo.axis !== null && !busy
  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (photo.kind !== 'new' || !movable) return
    // 손가락이 동그라미 밖으로 나가도 계속 따라오게 한다 (지원하지 않는 브라우저에서는 그냥 넘어간다)
    try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* 없어도 동그라미 안에서는 끌 수 있다 */ }
    drag.current = { start: photo.axis === 'x' ? event.clientX : event.clientY, position: photo.position }
  }
  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (photo.kind !== 'new' || !drag.current) return
    const moved = (photo.axis === 'x' ? event.clientX : event.clientY) - drag.current.start
    // 사진을 오른쪽(아래)으로 끌면 사진의 왼쪽(위)이 보인다 → 위치 값은 줄어든다
    movePhoto(drag.current.position - moved / (PREVIEW_SIDE * photo.slack))
  }
  function handlePointerUp() { drag.current = null }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const validationError = nicknameError(nickname)
    if (validationError) { setError(validationError); return }
    setBusy(true)
    setError('')
    let uploadedUrl: string | null = null
    try {
      // 새 사진은 먼저 올리고, 그 주소를 프로필에 저장한다
      if (photo.kind === 'new') uploadedUrl = await uploadAvatar(userId, await makeAvatarImage(photo.file, photo.position))
      const avatarUrl = photo.kind === 'new' ? uploadedUrl : photo.kind === 'keep' ? savedUrl : null
      await saveProfile({ nickname, avatarUrl, avatarColor: color })
      uploadedUrl = null // 저장됐으니 지우면 안 된다
      // 사진을 바꾸거나 지웠으면 예전 파일도 지운다
      if (savedUrl && savedUrl !== avatarUrl) await removeAvatarFile(savedUrl, userId)
      if (editing) navigate('/', { replace: true })
      // 첫 닉네임 설정은 AuthGuard가 확인하고 홈으로 이동한다.
    } catch (requestError) {
      // 프로필 저장에 실패했으면 방금 올린 사진은 쓸 곳이 없으니 지운다
      if (uploadedUrl) void removeAvatarFile(uploadedUrl, userId)
      setError(authErrorMessage(requestError, '프로필을 저장하지 못했어요. 다시 시도해 주세요.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`px-4 py-8 ${editing ? 'mx-auto max-w-md' : ''}`}>
      <h1 className="text-xl font-bold">{editing ? '프로필 수정' : '어떤 이름으로 만날까요?'}</h1>
      <p className="mt-2 text-sm leading-6 text-gray-600">
        {editing ? '닉네임과 프로필 사진을 바꿀 수 있어요.' : '이메일 인증이 완료됐어요. 거래할 때 사용할 닉네임을 정해 주세요.'}
      </p>
      <form onSubmit={handleSubmit} className="mt-8 space-y-6" noValidate>
        <div>
          <label htmlFor="nickname" className="mb-2 block text-sm font-semibold">닉네임</label>
          <input id="nickname" name="nickname" type="text" autoComplete="nickname" value={nickname}
            onChange={(event) => { setNickname(event.target.value); setError('') }} required disabled={busy}
            aria-invalid={Boolean(error)} aria-describedby={error ? 'nickname-help nickname-error' : 'nickname-help'}
            className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
          <p id="nickname-help" className="mt-2 text-xs text-gray-500">2~20자, 다른 사람과 겹치지 않는 이름을 입력해 주세요.</p>
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold">프로필 사진 <span className="font-normal text-gray-500">· 선택</span></p>
          <div className="flex items-center gap-4">
            <div onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}
              className={`shrink-0 rounded-full ${movable ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}>
              <Avatar userId={userId} nickname={nickname} avatarUrl={shownUrl} avatarColor={color} size="xl"
                objectPosition={photo.kind === 'new' && photo.axis ? (photo.axis === 'x' ? `${photo.position * 100}% 50%` : `50% ${photo.position * 100}%`) : undefined} />
            </div>
            <div className="min-w-0 space-y-2">
              <label className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-800 focus-within:ring-2 focus-within:ring-brand/20 ${busy ? 'opacity-60' : 'active:bg-gray-100'}`}>
                {shownUrl ? '사진 바꾸기' : '사진 고르기'}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} disabled={busy} className="sr-only" aria-describedby="photo-help" />
              </label>
              {shownUrl && (
                <button type="button" disabled={busy} onClick={() => changePhoto({ kind: 'none' })}
                  className="min-h-11 w-full rounded-lg px-2 text-sm text-gray-600 underline disabled:opacity-60">
                  기본 이미지로 바꾸기
                </button>
              )}
            </div>
          </div>
          {photo.kind === 'new' && photo.axis && (
            <label className="mt-3 block text-xs text-gray-600">
              보이는 부분 옮기기 <span className="text-gray-500">· 사진을 끌어도 돼요</span>
              <input type="range" min={0} max={100} step={1} value={Math.round(photo.position * 100)} disabled={busy}
                onChange={(event) => movePhoto(Number(event.target.value) / 100)}
                aria-label={photo.axis === 'x' ? '보이는 부분을 좌우로 옮기기' : '보이는 부분을 위아래로 옮기기'}
                className="mt-1 block h-11 w-full accent-brand" />
            </label>
          )}
          <p id="photo-help" className="mt-2 text-xs text-gray-500">얼굴이 아니어도 괜찮아요. 올리지 않으면 닉네임 첫 글자가 보여요.</p>
          {photoError && <p role="alert" className="mt-1 text-sm text-red-700">{photoError}</p>}
        </div>

        <fieldset disabled={busy}>
          <legend className="mb-2 text-sm font-semibold">기본 이미지 색 <span className="font-normal text-gray-500">· 선택</span></legend>
          <div role="radiogroup" aria-label="기본 이미지 색" className="grid grid-cols-8 gap-1">
            {AVATAR_COLORS.map((item, index) => {
              const picked = colorNumber === index + 1
              return (
                <button key={item.name} type="button" role="radio" aria-checked={picked} aria-label={item.name}
                  onClick={() => setColor(index + 1)} className="grid min-h-11 place-items-center">
                  <span style={{ backgroundColor: item.value }}
                    className={`block h-7 w-7 rounded-full ${picked ? 'ring-2 ring-gray-900 ring-offset-2' : ''}`} />
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-gray-500">
            {shownUrl ? '사진이 있으면 색 대신 사진이 보여요. 이 색은 기본 이미지에 쓰여요.' : '고르지 않으면 자동으로 정해진 색을 써요.'}
          </p>
        </fieldset>

        <div className="space-y-4">
          {error && <p id="nickname-error" role="alert" className="text-sm text-red-700">{error}</p>}
          <Button type="submit" disabled={busy}>{busy ? '저장 중…' : editing ? '저장하기' : '시작하기'}</Button>
          {editing && <Button type="button" variant="secondary" disabled={busy} onClick={() => navigate('/')}>취소</Button>}
        </div>
      </form>
      {!editing && !busy && <div className="mt-4"><SignOutButton /></div>}
    </section>
  )
}
