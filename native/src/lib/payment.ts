// The rules behind "Record payment": what the form starts with, and whether what was typed can be saved. Pure, so each is tested without the screen.
import { numberProblem } from '@/lib/format';
import { key, parse, today } from '@/lib/dates';
import type { FeePlan, Person } from '@/data/types';

const PLAN_MONTHS: Record<string, number> = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Annual: 12 };

export interface PaymentStart { amount: string; on: string; until: string }

/**
 * @step Start the form from the member's fee plan  @layer business
 * The amount is the member's fee, or the plan's. "Covers until" is one plan length after today, or after the current paid-until date when that is still in the future.
 */
export function suggestPayment(m: Person, plans: FeePlan[]): PaymentStart {
  const plan = plans.find((x) => x.id === m.fee_plan_id);
  const from = m.paid_until && parse(m.paid_until) > today() ? parse(m.paid_until) : today();
  const months = plan ? plan.months : PLAN_MONTHS[m.plan_name ?? ''] || 1;
  const until = new Date(from); until.setMonth(until.getMonth() + months);
  return { amount: String(m.fee_paise ? m.fee_paise / 100 : plan ? plan.fee_paise / 100 : ''), on: key(today()), until: key(until) };
}

/**
 * @step Check the amount and the dates  @layer business
 * Returns what to tell the owner, or null when the payment can be saved: an amount of at least 1 in whole rupees, and both dates picked.
 */
export function checkPaymentForm(f: { amount: string; on: string; until: string }): string | null {
  if (!f.amount || numberProblem(f.amount, 1) === 'range') return 'Enter the amount';
  if (numberProblem(f.amount, 1)) return 'Enter the amount in whole rupees';
  if (!f.on || !f.until) return 'Pick the dates';
  return null;
}
