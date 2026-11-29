export type CrashPlanId = 'crash9' | 'crash10' | 'crash11' | 'crash12'
export type PlanId = 'free' | 'scholar' | 'topper' | 'mastery' | CrashPlanId
export type BillingCycle = 'monthly' | 'annual'

// Crash course plans are a one-time fee per class (see oneTime); billing cycle is ignored for them.
export const PLANS: Record<PlanId, { name: string; monthly: number; annual: number; oneTime?: number }> = {
  free: { name: 'Chalkboard Free', monthly: 0, annual: 0 },
  scholar: { name: 'Scholar', monthly: 499, annual: 399 },
  topper: { name: 'Topper Pro', monthly: 1099, annual: 899 },
  mastery: { name: 'Mastery Infinity', monthly: 1999, annual: 1499 },
  crash9: { name: 'Crash Course (Class 9)', monthly: 0, annual: 0, oneTime: 4499 },
  crash10: { name: 'Crash Course (Class 10)', monthly: 0, annual: 0, oneTime: 4999 },
  crash11: { name: 'Crash Course (Class 11)', monthly: 0, annual: 0, oneTime: 5999 },
  crash12: { name: 'Crash Course (Class 12)', monthly: 0, annual: 0, oneTime: 6999 },
}

export const REFERRAL_DISCOUNT_PERCENT = 10

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === 'string' && v in PLANS
}

export function isPaidPlanId(v: unknown): v is Exclude<PlanId, 'free'> {
  return isPlanId(v) && v !== 'free'
}

export function isCrashPlanId(v: unknown): v is CrashPlanId {
  return isPlanId(v) && PLANS[v].oneTime !== undefined
}

export function isBillingCycle(v: unknown): v is BillingCycle {
  return v === 'monthly' || v === 'annual'
}

export function computeBaseAmountPaise(plan: Exclude<PlanId, 'free'>, cycle: BillingCycle): number {
  const info = PLANS[plan]
  if (info.oneTime !== undefined) return info.oneTime * 100
  const totalInr = cycle === 'annual' ? info.annual * 12 : info.monthly
  return totalInr * 100
}

export function formatInrFromPaise(paise: number): string {
  const rupees = Math.round(paise / 100)
  return `₹${rupees.toLocaleString('en-IN')}`
}
