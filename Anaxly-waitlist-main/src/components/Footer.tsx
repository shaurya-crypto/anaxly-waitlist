import { Link } from 'react-router-dom'
import { CtaPair } from './Buttons'
import { SOCIAL_PROFILES } from '../seo/content'

const CURRENT_YEAR = new Date().getFullYear()

// Adapted from the main Anaxly LandingFooter (AI_TUTOR/src/components/landing/LandingFooter.tsx).
export default function Footer({ onReserve }: { onReserve: () => void }) {
  return (
    <footer className="footer-wrap">
      <div className="footer-card">
        <div className="footer-inner">
          <CtaPair onReserve={onReserve} size="lg" />
          <nav aria-label="Footer Navigation" className="footer-nav">
            <Link className="lhl" to="/demo">Live Demo</Link>
            <Link className="lhl" to="/pricing">Pricing</Link>
            <Link className="lhl" to="/crash-course">Crash Course</Link>
            <Link className="lhl" to="/how-it-works">How it works</Link>
            <Link className="lhl" to="/cbse-board-exam">Board exam prep</Link>
            <Link className="lhl" to="/about">About</Link>
            <Link className="lhl" to="/careers">Careers</Link>
            <a className="lhl" href="mailto:support@anaxly.in?subject=Contact%20Anaxly">Contact</a>
          </nav>
          <nav aria-label="Anaxly on social media" className="footer-social">
            {SOCIAL_PROFILES.map((p) => (
              <a key={p.label} className="lhl" href={p.url} target="_blank" rel="me noopener noreferrer" aria-label={`Anaxly on ${p.label} (${p.handle})`}>
                {p.label}
              </a>
            ))}
          </nav>
          <div className="footer-legal">
            <Link className="lhl" to="/privacy">Privacy Policy</Link>
            <span aria-hidden="true">•</span>
            <Link className="lhl" to="/terms">Terms &amp; Conditions</Link>
            <span aria-hidden="true">•</span>
            <Link className="lhl" to="/refund">Refund Policy</Link>
            <span aria-hidden="true">•</span>
            <Link className="lhl" to="/cookies">Cookie Policy</Link>
            <span aria-hidden="true">•</span>
            <span>© {CURRENT_YEAR} Anaxly Inc.</span>
          </div>
        </div>
        <div className="footer-big" aria-hidden="true">ANAXLY</div>
      </div>
    </footer>
  )
}
