import { supabase } from './supabase'
import type { Listing } from './types'

// 관심(하트) 에 필요한 DB 요청 모음.
// 관심은 본인 것만 읽고 쓸 수 있다. (DB 접근 규칙, supabase/schema.sql 5-5)
// 그래서 판매자도 누가 자기 글을 관심에 담았는지 볼 수 없다.

/** 내가 이 글을 관심에 담았는지 */
export async function isFavorite(listingId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('favorites').select('listing_id')
    .eq('listing_id', listingId).eq('user_id', userId).maybeSingle()
  if (error) throw error
  return Boolean(data)
}

/** 관심에 담거나(on = true) 뺀다(on = false). 같은 요청을 두 번 보내도 결과가 같다. */
export async function setFavorite(listingId: string, userId: string, on: boolean): Promise<void> {
  if (on) {
    const { error } = await supabase.from('favorites').insert({ listing_id: listingId, user_id: userId })
    // 23505 = 이미 담겨 있음. 원하는 결과와 같으니 성공으로 본다.
    if (error && error.code !== '23505') throw error
    return
  }
  const { error } = await supabase.from('favorites').delete()
    .eq('listing_id', listingId).eq('user_id', userId)
  if (error) throw error
}

/** 내 활동 · 관심 목록. 최근에 담은 순서로 돌려준다. */
export async function loadFavoriteListings(userId: string): Promise<Listing[]> {
  const { data, error } = await supabase.from('favorites').select('listing_id, created_at')
    .eq('user_id', userId).order('created_at', { ascending: false })
  if (error) throw error
  const ids = (data as { listing_id: string }[]).map((row) => row.listing_id)
  if (ids.length === 0) return []

  const { data: rows, error: listingError } = await supabase.from('listings').select('*').in('id', ids)
  if (listingError) throw listingError
  const order = new Map(ids.map((id, index) => [id, index]))
  return (rows as Listing[]).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
}
