import { useState } from 'react'
import { thumbnailOf } from '../lib/listing-images'

/**
 * 목록에 쓰는 대표 사진. 큰 원본 대신 작은 사진(600px)을 받아 전송량을 아낀다.
 * 작은 사진이 없으면(예전에 올린 글 등) 원본을 대신 보여 준다. 상세 화면은 이 컴포넌트를 쓰지 않고 원본을 보여 준다.
 */
export default function ListingThumb({ url, className, lazy = false }: { url: string | undefined; className: string; lazy?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const useOriginal = failedUrl === url
  return (
    <img
      src={url && !useOriginal ? thumbnailOf(url) : url}
      alt=""
      loading={lazy ? 'lazy' : undefined}
      onError={() => { if (url && !useOriginal) setFailedUrl(url) }}
      className={className}
    />
  )
}
