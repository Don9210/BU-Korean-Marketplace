import { Link } from 'react-router-dom'

interface Props {
  /** 로그인한 화면에서만 켠다. "의견 보내기" 링크를 누르면 내 활동 맨 아래의 의견 칸으로 간다 */
  feedbackLink?: boolean
}

/** 화면 맨 아래의 만든이 표시와 "학교와 관계없는 비공식 서비스" 안내. 로그인 전·후 화면 틀(AuthLayout, AppLayout)이 함께 쓴다. 괄호 안은 졸업 연도. */
export default function Credits({ feedbackLink = false }: Props) {
  return (
    <footer className="px-4 py-6 text-center text-[11px] leading-5 text-gray-400">
      <p>만든이: LikeLion 중고거래 팀</p>
      <p>이동원 (2027), 신동준 (2027), 이준성 (2030)</p>
      <p className="mt-2">학생들이 만든 비공식 서비스입니다.</p>
      <p lang="en">Not affiliated with or endorsed by Boston University.</p>
      {feedbackLink && (
        <Link to="/me#feedback" className="mt-1 inline-block px-2 py-2 text-xs font-semibold text-gray-600 underline">
          의견 보내기
        </Link>
      )}
    </footer>
  )
}
