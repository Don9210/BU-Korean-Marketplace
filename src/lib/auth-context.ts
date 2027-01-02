import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Profile } from './types'

/** 프로필 설정·수정 화면이 저장하는 값 */
export interface ProfileChanges {
  nickname: string
  /** 프로필 사진 주소. null = 기본 이미지(닉네임 첫 글자 동그라미) */
  avatarUrl: string | null
  /** 동그라미 색 번호(1~8). null = 자동 */
  avatarColor: number | null
}

interface AuthContextValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  error: string | null
  retry: () => void
  saveProfile: (changes: ProfileChanges) => Promise<void>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('AuthProvider 안에서 useAuth를 사용해야 합니다.')
  return context
}
