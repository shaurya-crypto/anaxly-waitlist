export type CrashPlanId = 'crash9' | 'crash10' | 'crash11' | 'crash12'
export type SubscriptionPlanId = 'scholar' | 'topper' | 'mastery'
export type PlanId = 'free' | SubscriptionPlanId | CrashPlanId
export type BillingCycle = 'monthly' | 'annual'

export const PLANS: Record<PlanId, { name: string; monthly: number; annual: number; tokens?: number; oneTime?: number }> = {
  free: { name: 'Chalkboard Free', monthly: 0, annual: 0, tokens: 50 },
  scholar: { name: 'Scholar', monthly: 699, annual: 658, tokens: 300 },
  topper: { name: 'Topper Pro', monthly: 1199, annual: 1098, tokens: 500 },
  mastery: { name: 'Mastery Infinity', monthly: 1899, annual: 1758, tokens: 790 },
  crash9: { name: 'Crash Course (Class 9)', monthly: 0, annual: 0, oneTime: 4499 },
  crash10: { name: 'Crash Course (Class 10)', monthly: 0, annual: 0, oneTime: 4999 },
  crash11: { name: 'Crash Course (Class 11)', monthly: 0, annual: 0, oneTime: 5999 },
  crash12: { name: 'Crash Course (Class 12)', monthly: 0, annual: 0, oneTime: 6999 },
}

export const TOKEN_PACKS: Record<string, { name: string; tokens: number; price: number }> = {
  quick_doubt: { name: 'Quick Doubt Pack', tokens: 100, price: 221 },
  chapter_finisher: { name: 'Chapter Finisher Pack', tokens: 250, price: 529 },
  exam_sprint: { name: 'Exam Sprint Pack', tokens: 600, price: 1229 },
  board_topper_vault: { name: 'Board Topper Vault', tokens: 1500, price: 3049 },
}

export const INCLUDED_ENTITLEMENTS: Record<SubscriptionPlanId, Record<string, number>> = {
  scholar: { camera_minutes: 15, avatar_minutes: 0, flashcard_decks: 3, summaries: 3, pyq_questions: 5, mock_exams: 0, exam_blitz: 0, clean_pdf_exports: 1, all_board_access: 0, parent_reports: 0 },
  topper: { camera_minutes: 30, avatar_minutes: 5, flashcard_decks: 5, summaries: 5, pyq_questions: 10, mock_exams: 0, exam_blitz: 1, clean_pdf_exports: 1, all_board_access: 0, parent_reports: 0 },
  mastery: { camera_minutes: 45, avatar_minutes: 0, flashcard_decks: 10, summaries: 10, pyq_questions: 20, mock_exams: 1, exam_blitz: 1, clean_pdf_exports: 1, all_board_access: 1, parent_reports: 1 },
}

export const REFERRAL_DISCOUNT_PERCENT = 10
export const PAYMENT_FEE_RATE = 0.0236
export const MONTHLY_INFRA_COST_INR = 5.54
export const TOKEN_COGS_INR = 0.554
export const PLAN_MARGIN_COSTS: Record<SubscriptionPlanId, { aiCostInr: number; perkCostInr: number }> = {
  scholar: { aiCostInr: 300 * TOKEN_COGS_INR, perkCostInr: 8.06 },
  topper: { aiCostInr: 500 * TOKEN_COGS_INR, perkCostInr: 17.39 },
  mastery: { aiCostInr: 790 * TOKEN_COGS_INR, perkCostInr: 40.73 },
}

export function minimumSafePricePaise(variableCostInr: number, includeMonthlyInfra = true): number {
  const fixedCostInr = includeMonthlyInfra ? MONTHLY_INFRA_COST_INR : 0
  // Leave enough revenue after gateway fees for COGS to remain strictly below 30%.
  const requiredInr = (variableCostInr + fixedCostInr) / (1 - 0.70 - PAYMENT_FEE_RATE)
  return Math.floor(requiredInr * 100) + 1
}

export function minimumSafePlanPricePaise(plan: SubscriptionPlanId): number {
  const costs = PLAN_MARGIN_COSTS[plan]
  return minimumSafePricePaise(costs.aiCostInr + costs.perkCostInr)
}

export function minimumSafePlanAmountPaise(plan: SubscriptionPlanId, cycle: BillingCycle): number {
  const monthlyFloor = minimumSafePlanPricePaise(plan)
  return cycle === 'annual' ? monthlyFloor * 12 : monthlyFloor
}

export function minimumSafeTokenPackPricePaise(packId: keyof typeof TOKEN_PACKS): number {
  return minimumSafePricePaise(TOKEN_PACKS[packId].tokens * TOKEN_COGS_INR)
}

export function isPlanId(v: unknown): v is PlanId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(PLANS, v)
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

export function isTokenPackId(v: unknown): v is keyof typeof TOKEN_PACKS {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(TOKEN_PACKS, v)
}

export function computeBaseAmountPaise(plan: Exclude<PlanId, 'free'>, cycle: BillingCycle): number {
  const info = PLANS[plan]
  if (info.oneTime !== undefined) return info.oneTime * 100
  return (cycle === 'annual' ? info.annual * 12 : info.monthly) * 100
}

export function computeTokenPackAmountPaise(packId: keyof typeof TOKEN_PACKS): number {
  return TOKEN_PACKS[packId].price * 100
}

export function estimateGrossMarginPercent(params: {
  priceInr: number
  aiCostInr: number
  perkCostInr: number
  includeMonthlyInfra?: boolean
}): number {
  const processing = params.priceInr * PAYMENT_FEE_RATE
  const infra = params.includeMonthlyInfra === false ? 0 : MONTHLY_INFRA_COST_INR
  const cogs = params.aiCostInr + params.perkCostInr + processing + infra
  return (1 - cogs / params.priceInr) * 100
}

export function formatInrFromPaise(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`
}
