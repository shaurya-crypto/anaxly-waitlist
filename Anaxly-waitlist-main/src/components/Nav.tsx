import { Link } from 'react-router-dom'
import { CtaPair } from './Buttons'

export default function Nav({ onReserve }: { onReserve: () => void }) {
  return (
    <header className="nav">
      <Link to="/" className="wordmark" aria-label="Anaxly home">Anaxly</Link>
      <div className="nav-right">
        <details className="nav-menu"><summary aria-label="Navigation menu">Menu</summary><nav aria-label="Main navigation"><Link to="/">Home</Link><Link to="/join?check=1">Check my reserved seat</Link></nav></details>
        <CtaPair onReserve={onReserve} />
      </div>
    </header>
  )
}
