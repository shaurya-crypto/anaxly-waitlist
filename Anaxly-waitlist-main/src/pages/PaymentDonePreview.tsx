import { useState } from 'react'
import { Link } from 'react-router-dom'

export default function PaymentDonePreview() {
  const [copied, setCopied] = useState(false)
  const shareLink = 'https://www.anaxly.in/?ref=ANAXLY10'

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* clipboard blocked: link remains visible */ }
  }

  return (
    <div className="auth">
      <div className="auth-card beam">
        <p className="eyebrow" style={{ color: '#15803D' }}>Payment Successful • Crash Course Active</p>
        <h1>You're enrolled in Class 10 Crash Course</h1>
        <p className="auth-sub" style={{ fontWeight: 700, color: '#15803D', marginTop: 4 }}>
          Classes will start from 16 December.
        </p>
        <p className="auth-sub">
          We sent your course enrollment confirmation &amp; receipt to <b>student@example.com</b> from <b>support@anaxly.in</b>.
        </p>
        <div className="receipt-box">
          <div><span>Plan</span><b>Class 10 Crash Course (60-day course)</b></div>
          <div><span>Code (ANAXLYP200)</span><b className="ok-text">−₹200</b></div>
          <div><span>Amount paid</span><b>₹4,799</b></div>
          <div><span>Payment ID</span><code>pay_preview_demo12345</code></div>
          <div><span>Order ID</span><code>order_preview_demo12345</code></div>
        </div>
        <div className="field referral-share">
          <span>Your referral code (friends get 10% off)</span>
          <p className="ref-code">ANAXLY10</p>
          <div className="ref-link">
            <code>{shareLink}</code>
            <button type="button" className="btn btn-ghost md" onClick={copyLink}><span>{copied ? 'Copied' : 'Copy'}</span></button>
          </div>
        </div>
        <Link to="/" className="btn btn-primary md"><span>Back to home</span></Link>
      </div>
    </div>
  )
}
