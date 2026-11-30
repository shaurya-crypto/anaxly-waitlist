// Waitlist, early-access checkout & Anaxly AI Tutor legal pages.
// Aligned with India's Digital Personal Data Protection (DPDP) Act, 2023,
// Consumer Protection (E-Commerce) Rules, and Razorpay merchant compliance.

const UPDATED = 'November 30, 2026'
const CONTACT = 'support@anaxly.in'
const Mail = () => <a href={`mailto:${CONTACT}`}>{CONTACT}</a>

function Shell({ title, tag, children }: { title: string; tag: string; children: React.ReactNode }) {
  return (
    <article className="legal">
      <p className="eyebrow">{tag}</p>
      <h1>{title}</h1>
      <p className="legal-updated">Last Updated &amp; Effective Date: {UPDATED}</p>
      {children}
    </article>
  )
}

export function Privacy() {
  return (
    <Shell title="Privacy Policy" tag="Data Protection &amp; DPDP Compliance">
      <h2>1. Our Privacy Commitment</h2>
      <p>
        This Privacy Policy explains how <strong>Anaxly Inc.</strong> (&ldquo;Anaxly&rdquo;, &ldquo;we&rdquo;, &ldquo;our&rdquo;)
        collects, uses, and protects personal data across both the <strong>Anaxly Waitlist &amp; Checkout</strong> site and
        the <strong>Anaxly 1-on-1 AI Tutor</strong> platform. We comply with India&rsquo;s{' '}
        <strong>Digital Personal Data Protection (DPDP) Act, 2023</strong>, and we{' '}
        <strong>never sell your data, never show third-party advertisements, and never use student data for unrelated marketing.</strong>
      </p>

      <h2>2. Information We Collect</h2>
      <p>Depending on whether you are joining the waitlist, subscribing, or learning in the classroom, we collect:</p>
      <ul>
        <li><strong>Account &amp; Verification Data:</strong> Email address, 6-digit OTP verification status and timestamps, student name, class (Classes 9–12), and school board (CBSE, ICSE, or IB).</li>
        <li><strong>Subscription &amp; Billing Data:</strong> Selected plan (Free, Scholar, Topper Pro, Mastery Infinity, or 60-Day Crash Course), billing cycle, Razorpay order ID, payment ID, amount paid, and validity dates. <strong>We never collect or store raw card numbers, CVVs, or UPI PINs</strong>—all payment credentials are processed directly by Razorpay.</li>
        <li><strong>Referral &amp; Promo Code Data:</strong> Your personal shareable referral code and the single referral or discount code applied at checkout.</li>
        <li><strong>Learning &amp; Classroom Data (Main Platform):</strong> Live voice/audio and text interactions during Socratic tutoring, digital chalkboard notes/drawings, textbook progress, quiz/mock-exam responses, and optional notebook camera homework images uploaded by you for step-by-step error checking.</li>
        <li><strong>Technical &amp; Analytics Data:</strong> Essential session storage (e.g., referral code persistence) and privacy-respecting usage telemetry (Microsoft Clarity and Vercel Analytics) to diagnose bugs and improve page performance.</li>
      </ul>

      <h2>3. How We Use Your Information</h2>
      <ul>
        <li>To verify email ownership via 6-digit OTP before reserving a waitlist seat or processing checkout.</li>
        <li>To activate subscriptions, process Razorpay payments, and send transactional receipts and batch-access emails.</li>
        <li>To deliver real-time 1-on-1 Socratic voice/video tutoring, chalkboard derivations, and personalized revision notes.</li>
        <li>To enforce our &ldquo;One code, one use&rdquo; referral and promotional discount policy fairly.</li>
        <li>To send optional parent weekly progress summaries where enabled.</li>
      </ul>

      <h2>4. Third-Party Sub-Processors</h2>
      <ul>
        <li><strong>Supabase (PostgreSQL, Auth &amp; Edge Functions):</strong> Stores waitlist, OTPs, payment orders, and learning progress, protected by Row Level Security (RLS).</li>
        <li><strong>Google Gemini API:</strong> Powers real-time Socratic tutoring, chalkboard reasoning, and homework diagnostics.</li>
        <li><strong>Simli:</strong> Renders the real-time face-to-face AI video teacher stream for Topper Pro and Mastery Infinity classes.</li>
        <li><strong>Razorpay:</strong> Processes UPI, card, and net-banking payments securely.</li>
        <li><strong>Brevo:</strong> Delivers email OTPs (from <code>no-reply@anaxly.in</code>) and receipts/access emails (from <code>support@anaxly.in</code>).</li>
        <li><strong>Vercel &amp; Microsoft Clarity:</strong> Hosts the web application and provides aggregated UX diagnostics.</li>
      </ul>

      <h2>5. Protection of Minor Students (Classes 9–12)</h2>
      <p>
        Anaxly is built strictly for school students in <strong>Classes 9–12</strong>. If you are under 18, you must have a
        parent or legal guardian review and consent to your waitlist registration, subscription payment, and platform use.
        Parents and guardians may request access to, correction of, or deletion of their child&rsquo;s data at any time.
      </p>

      <h2>6. Retention, Your Rights &amp; Deletion</h2>
      <div className="legal-box">
        <p>
          We retain your account and learning records while your subscription or waitlist entry is active, and retain
          statutory payment/invoice records as required by Indian tax law. Under the DPDP Act, you have the right to
          access, correct, or erase your personal data, and to withdraw consent. Email: <Mail />
        </p>
        <p>All verified deletion requests are executed within <strong>7 business days</strong>.</p>
      </div>

      <h2>7. Grievance Officer</h2>
      <div className="legal-box">
        <h3>Shaurya Prabhakar</h3>
        <p>Data Protection &amp; Grievance Lead, Anaxly Inc.</p>
        <p>Email: <Mail /></p>
      </div>
    </Shell>
  )
}

export function Terms() {
  return (
    <Shell title="Terms &amp; Conditions" tag="Waitlist, Checkout &amp; Platform Terms">
      <h2>1. Acceptance of Terms</h2>
      <p>
        These Terms &amp; Conditions govern your use of the <strong>Anaxly</strong> waitlist, early-access checkout, and AI
        tutoring platform. By verifying your email, reserving a seat, or completing payment, you agree to these Terms, our
        Privacy Policy, Refund Policy, and Cookie Policy. Anaxly serves school students in <strong>Classes 9 to 12</strong>.
        If you are under 18, you confirm you have a parent or guardian&rsquo;s consent.
      </p>

      <h2>2. Subscriptions, Crash Courses &amp; Billing</h2>
      <ul>
        <li>Joining the free waitlist carries no charge and opens in rolling batches.</li>
        <li>Paid plans (<strong>Scholar</strong>, <strong>Topper Pro</strong>, <strong>Mastery Infinity</strong>) and the <strong>60-Day Crash Course</strong> are one-time Razorpay payments in Indian Rupees (INR). <strong>Plans do not auto-renew</strong>; you may renew manually when your term ends.</li>
        <li>Annual plan prices display the monthly equivalent, while the full 12-month total is billed upfront.</li>
        <li>Monthly class/token allowances reset each period; separate one-time token packs (where offered) do not expire.</li>
      </ul>

      <h2>3. Referral &amp; Discount Codes (&ldquo;One Code, One Use&rdquo;)</h2>
      <ul>
        <li>Only <strong>one code</strong>—either a friend&rsquo;s referral code or a promo code—may be applied per checkout. Codes cannot be stacked.</li>
        <li>Each email address may redeem a referral or promo code only once. Single-use vouchers deactivate immediately upon redemption.</li>
        <li>Self-referrals and fake multi-account signups are prohibited and will result in code revocation.</li>
      </ul>

      <h2>4. Acceptable Use</h2>
      <p>You agree NOT to:</p>
      <ul>
        <li>Verify or sign up with an email address you do not own or impersonate another student or parent.</li>
        <li>Abuse referral/promo codes, run automated scrapers, or attempt to bypass authentication, rate limits, or payment checks.</li>
        <li>Upload unlawful, abusive, or non-educational content to the classroom or homework camera tool.</li>
      </ul>

      <h2>5. Intellectual Property</h2>
      <p>
        The Anaxly name, logo, chalkboard engine, UI designs, and curriculum structuring are the intellectual property of
        Anaxly Inc. You retain ownership of your own uploaded homework photos and personal study notes.
      </p>

      <h2>6. Educational Disclaimer</h2>
      <p>
        Anaxly is provided on an &ldquo;AS IS&rdquo; and &ldquo;AS AVAILABLE&rdquo; basis as a supplemental 1-on-1 learning
        tool. While we align closely with CBSE/NCERT and board marking schemes, Anaxly does not guarantee specific exam
        scores or rankings.
      </p>

      <h2>7. Governing Law &amp; Contact</h2>
      <p>
        These Terms are governed by the laws of India. For support or legal notices, contact <Mail />.
      </p>
    </Shell>
  )
}

export function Refund() {
  return (
    <Shell title="Refund &amp; Cancellation Policy" tag="Payments &amp; Razorpay Compliance">
      <h2>1. 7-Day Satisfaction Refund Window</h2>
      <p>
        We want every student and parent to feel confident subscribing to Anaxly. You may request a full refund within{' '}
        <strong>7 calendar days</strong> of your initial payment for any paid plan (<strong>Scholar</strong>,{' '}
        <strong>Topper Pro</strong>, <strong>Mastery Infinity</strong>) or <strong>60-Day Crash Course</strong>, provided:
      </p>
      <ul>
        <li>Fewer than <strong>2 live Socratic classes</strong> have been attended during the 7-day window, or</li>
        <li>You experienced a verified technical issue on our platform that prevented you from accessing your classes and our support team could not resolve it within 48 hours.</li>
      </ul>

      <h2>2. Non-Refundable Cases</h2>
      <ul>
        <li>Requests made after 7 calendar days from the payment date, or after 2 or more live classes have been completed.</li>
        <li>Accounts terminated for violating our Terms &amp; Conditions (such as referral/promo code abuse).</li>
        <li>Promotional discounts or referral credits have no cash value and are not refunded separately.</li>
      </ul>

      <h2>3. Duplicate or Failed Transactions</h2>
      <p>
        If your bank account or UPI is debited for a failed transaction or you are accidentally charged twice for the same
        order, the duplicate amount is automatically reversed by Razorpay or refunded in full upon verification.
      </p>

      <h2>4. Cancellations</h2>
      <p>
        Because Anaxly plans are <strong>one-time payments with no auto-renewal</strong>, you will never be billed
        automatically at the end of your month, year, or 60-day crash course. You can also request removal from the free
        waitlist at any time.
      </p>

      <h2>5. How to Request a Refund &amp; Timelines</h2>
      <div className="legal-box">
        <p>
          Email <Mail /> from your registered email address with your <strong>Razorpay Payment ID</strong> or{' '}
          <strong>Order ID</strong> and a brief reason.
        </p>
        <p>
          Approved refunds are initiated within <strong>2 business days</strong> and credited back to your original
          payment method (UPI, card, or bank account) within <strong>5–7 business days</strong>, depending on your bank.
        </p>
      </div>
    </Shell>
  )
}

export function Cookies() {
  return (
    <Shell title="Cookie &amp; Storage Policy" tag="Cookies &amp; Browser Storage">
      <h2>1. What We Use</h2>
      <p>
        Anaxly keeps browser storage minimal. We do <strong>not</strong> use third-party advertising cookies or cross-site
        behavioral tracking. We only use essential storage and privacy-focused diagnostics:
      </p>
      <ul>
        <li><strong>Essential Session &amp; Auth Storage:</strong> On the waitlist, <code>sessionStorage</code> (<code>anaxly_ref</code>) remembers a referral code while you browse plans. On the main learning platform, Supabase Auth uses essential first-party cookies/storage to keep you signed in securely.</li>
        <li><strong>Payment Security (Razorpay):</strong> When you open the Razorpay checkout modal, Razorpay may set strictly necessary security/fraud-prevention cookies required by banking regulations.</li>
        <li><strong>Performance &amp; UX Diagnostics:</strong> We use <strong>Microsoft Clarity</strong> and <strong>Vercel Analytics</strong> to understand aggregate page load speed, layout issues, and feature usage so we can fix bugs faster.</li>
      </ul>

      <h2>2. Managing Cookies</h2>
      <p>
        You can clear or block cookies and site storage anytime through your browser settings. Please note that disabling
        essential storage or third-party payment cookies may prevent Razorpay checkout or login sessions from working
        correctly.
      </p>

      <h2>3. Contact</h2>
      <p>Questions about cookies or browser storage? Email <Mail />.</p>
    </Shell>
  )
}
