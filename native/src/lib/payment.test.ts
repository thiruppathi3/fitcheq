import { checkPaymentForm, suggestPayment } from './payment';
import type { FeePlan, Person } from '@/data/types';

const plan = (o: Partial<FeePlan> = {}): FeePlan => ({ id: 'p1', name: 'Quarterly', months: 3, fee_paise: 700000, details: null, active: true, ...o });
const member = (o: Record<string, unknown> = {}): Person => ({ fee_plan_id: null, plan_name: null, fee_paise: null, paid_until: null, ...o } as unknown as Person);

beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 11, 6, 10)); });   // 6 Dec 2026
afterEach(() => jest.useRealTimers());

describe('suggestPayment, what the form starts with', () => {
  test('uses the member’s own fee, and the plan length counted from today when overdue', () => {
    const s = suggestPayment(member({ fee_plan_id: 'p1', fee_paise: 280000, paid_until: '2026-11-01' }), [plan()]);
    expect(s).toEqual({ amount: '2800', on: '2026-12-06', until: '2027-03-06' });
  });
  test('falls back to the plan’s fee when the member has none', () => {
    expect(suggestPayment(member({ fee_plan_id: 'p1' }), [plan()]).amount).toBe('7000');
  });
  test('counts from the current end date while the membership is still running', () => {
    expect(suggestPayment(member({ fee_plan_id: 'p1', paid_until: '2026-12-20' }), [plan({ months: 1 })]).until).toBe('2027-01-20');
  });
  test('without a plan, uses the plan name’s length, and one month when unknown', () => {
    expect(suggestPayment(member({ plan_name: 'Annual' }), []).until).toBe('2027-12-06');
    expect(suggestPayment(member({ plan_name: 'Mystery' }), []).until).toBe('2027-01-06');
  });
  test('no fee anywhere leaves the amount empty', () => {
    expect(suggestPayment(member(), []).amount).toBe('');
  });
});

describe('checkPaymentForm, can this be saved', () => {
  const ok = { amount: '2500', on: '2026-12-06', until: '2027-01-06' };
  test('a good payment has no problem', () => expect(checkPaymentForm(ok)).toBeNull());
  test('needs an amount of at least 1', () => {
    for (const amount of ['', '0', '-5', 'abc']) expect(checkPaymentForm({ ...ok, amount })).toBe('Enter the amount');
  });
  test('needs whole rupees', () => expect(checkPaymentForm({ ...ok, amount: '10.5' })).toBe('Enter the amount in whole rupees'));
  test('needs both dates', () => {
    expect(checkPaymentForm({ ...ok, on: '' })).toBe('Pick the dates');
    expect(checkPaymentForm({ ...ok, until: '' })).toBe('Pick the dates');
  });
});
