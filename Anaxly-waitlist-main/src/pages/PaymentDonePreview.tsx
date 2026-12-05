import PaymentDoneExperience from '../components/PaymentDoneExperience'

export default function PaymentDonePreview() {
  return (
    <PaymentDoneExperience
      kind="paid"
      planName="Class 10 Crash Course"
      isCrashCourse={true}
      billingLabel="60-day course"
      email="student@example.com"
      emailSent={true}
      discountPaise={20000}
      appliedCode="ANAXLYP200"
      amountPaidPaise={479900}
      paymentId="pay_preview_demo12345"
      orderId="order_preview_demo12345"
      referralCode="ANAXLY10"
      showDec16Notice={true}
    />
  )
}
