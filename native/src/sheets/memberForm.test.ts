// The two pure steps of the Add member flow: what the form says is wrong, and the details it saves.
import { buildMemberDetails, checkMemberForm } from './MemberSheet';

const ok = { edit: false, name: 'Asha Rao', phone: '98765 43210', password: 'abcd1234', height: '165', start: '70', target: '62', fee: '1500' };

describe('checkMemberForm', () => {
  test('a good form has nothing wrong', () => { expect(checkMemberForm(ok)).toBeNull(); });
  test('asks in order: name, number, password, ranges, fee', () => {
    expect(checkMemberForm({ ...ok, name: '  ', phone: '1', password: '' })).toBe('Enter the name');
    expect(checkMemberForm({ ...ok, phone: '12345' })).toBe('Enter a 10-digit mobile number');
    expect(checkMemberForm({ ...ok, password: 'short' })).toBe('Use at least 8 characters');
    expect(checkMemberForm({ ...ok, height: '50' })).toBe('Height looks wrong');
    expect(checkMemberForm({ ...ok, start: '70.55' })).toBe('Starting weight can have one decimal place');
    expect(checkMemberForm({ ...ok, fee: '-5' })).toBe('Fee looks wrong');
    expect(checkMemberForm({ ...ok, fee: '10.5' })).toBe('Enter the fee in whole rupees');
  });
  test('an edit does not ask for a password; blank optional numbers are fine', () => {
    expect(checkMemberForm({ ...ok, edit: true, password: '' })).toBeNull();
    expect(checkMemberForm({ ...ok, height: '', start: '', target: '', fee: '' })).toBeNull();
  });
});

describe('buildMemberDetails', () => {
  const base = { trainer: '', diet: 'veg', goal: 'lose', height: '165', start: '70.5', target: '', fee: '1500', paid: '', plan: undefined, keepPlanName: 'Custom' };
  test('turns the form into what is saved: money in paise, blanks as null', () => {
    expect(buildMemberDetails(base)).toEqual({ trainer_id: null, diet_type: 'veg', goal: 'lose', height_cm: 165, start_weight: 70.5, target_weight: null, fee_plan_id: null, plan_name: 'Custom', fee_paise: 150000, paid_until: null });
  });
  test('a chosen fee plan gives its id and name; an edit keeps the name it had', () => {
    const d = buildMemberDetails({ ...base, trainer: 't1', diet: 'nonveg', goal: 'gain', paid: '2026-12-31', plan: { id: 'p1', name: 'Gold' } });
    expect([d.trainer_id, d.diet_type, d.goal, d.fee_plan_id, d.plan_name, d.paid_until]).toEqual(['t1', 'nonveg', 'gain', 'p1', 'Gold', '2026-12-31']);
    expect(buildMemberDetails({ ...base, keepPlanName: 'Monthly' }).plan_name).toBe('Monthly');
    expect(buildMemberDetails({ ...base, fee: '' }).fee_paise).toBeNull();
  });
});
