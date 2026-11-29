import { Link } from 'react-router-dom'
import { CtaPair } from './Buttons'

export default function Nav({ onReserve }: { onReserve: () => void }) {
  return (
    <header className="nav">
      <Link to="/" className="wordmark" aria-label="Anaxly home">Anaxly</Link>
      <div className="nav-right">
        <Link to="/crash-course" className="nav-link">Crash Course</Link>
        <CtaPair onReserve={onReserve} />
      </div>
    </header>
  )
}
