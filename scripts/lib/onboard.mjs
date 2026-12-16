// Onboarding a gym: creates the gym and its first owner. Operator-only (needs the service-role key), because the Edge Function can only be used by an
// owner who already exists and always works inside that owner's own gym. Everything the owner does afterwards (members, trainers, passwords) goes
// through the app and that function as usual.
//   a gym row, an auth user (mobile number + password, mapped to the internal email), and a profile with role "admin".
// If a step fails, the earlier ones are undone, so there are never half-created gyms or logins.
import { randomInt } from 'node:crypto';

export const LOGIN_DOMAIN = 'login.fitcheq.inraasolution.com';
export const APP_URL = { prod: 'https://fitcheq.inraasolution.com', staging: 'http://localhost:8081' };
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // the same easy-to-read letters as the app's generated passwords
export const generatePassword = () => { const s = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); return 'Fit-' + s.slice(0, 4) + '-' + s.slice(4); };
export const phone10 = (p) => String(p ?? '').replace(/\D/g, '').slice(-10);
const first = (name) => String(name).trim().split(/\s+/)[0];

export function validate(input) {
  const gym = String(input.gymName ?? '').trim(), owner = String(input.ownerName ?? '').trim(), phone = phone10(input.ownerPhone);
  if (!gym) throw new Error('Enter the gym name');
  if (!owner) throw new Error('Enter the owner’s name');
  if (phone.length !== 10) throw new Error('Enter the owner’s 10-digit mobile number'); // the same rule as the admin function
  const password = input.password || generatePassword();
  if (password.length < 8) throw new Error('The password needs at least 8 characters');
  return { gym, owner, phone, password, address: input.address?.trim() || null, gymPhone: input.gymPhone?.trim() || null };
}

// the message to give the owner, the same wording the app's sign-in sheet uses
export const loginMessage = ({ owner, gym, appUrl, phone, password }) =>
  `Hi ${first(owner)}, your Fitcheq app login for ${gym} is ready.\nOpen: ${appUrl}\nMobile: ${phone}\nPassword: ${password}\nPlease change the password after signing in.`;

const must = (r, msg) => { if (r.error) throw new Error(msg + ' (' + r.error.message + ')'); return r.data; };

export async function onboardOwner(sb, input, { appUrl, dryRun = false } = {}) {
  const v = validate(input);
  // read-only checks first
  const taken = must(await sb.from('fq_profiles').select('id').eq('phone', v.phone).maybeSingle(), 'Could not check the mobile number');
  if (taken) throw new Error('This mobile number already has a login');
  const same = must(await sb.from('fq_gyms').select('id').eq('name', v.gym), 'Could not check the gym name');
  if (same.length && !input.allowDuplicateName) throw new Error(`A gym called "${v.gym}" already exists; use a different name or pass --allow-duplicate-name`);
  const message = loginMessage({ ...v, appUrl, phone: v.phone });
  if (dryRun) return { dryRun: true, message, password: v.password };

  const { data: created, error } = await sb.auth.admin.createUser({ email: `${v.phone}@${LOGIN_DOMAIN}`, password: v.password, email_confirm: true, user_metadata: { full_name: v.owner, phone: v.phone } });
  if (error || !created?.user) throw new Error(/registered|exists/i.test(error?.message ?? '') ? 'This mobile number already has a login' : 'Could not create the login (' + (error?.message ?? 'no user returned') + ')');
  const ownerId = created.user.id;
  let gymId = null;
  try {
    gymId = must(await sb.from('fq_gyms').insert({ name: v.gym, address: v.address, phone: v.gymPhone }).select('id').single(), 'Could not create the gym').id;
    must({ error: (await sb.from('fq_profiles').insert({ id: ownerId, gym_id: gymId, role: 'admin', full_name: v.owner, phone: v.phone })).error }, 'Could not save the owner’s profile');
  } catch (e) {
    if (gymId) await sb.from('fq_gyms').delete().eq('id', gymId);   // cascades to anything created under it
    await sb.auth.admin.deleteUser(ownerId);
    throw e;
  }
  return { gymId, ownerId, message, password: v.password };
}

// For an owner who has forgotten their password (there is no email recovery). Works for owners only: an owner resets members and trainers in the app.
export async function resetOwnerPassword(sb, { phone, password }) {
  const p = phone10(phone), pw = password || generatePassword();
  if (pw.length < 8) throw new Error('The password needs at least 8 characters');
  const prof = must(await sb.from('fq_profiles').select('id, role, full_name').eq('phone', p).maybeSingle(), 'Could not look the owner up');
  if (!prof) throw new Error('No login with that mobile number');
  if (prof.role !== 'admin') throw new Error('That login is not an owner; the owner resets members’ and trainers’ passwords in the app');
  const { error } = await sb.auth.admin.updateUserById(prof.id, { password: pw });
  if (error) throw new Error('Could not reset the password (' + error.message + ')');
  return { ownerId: prof.id, name: prof.full_name, password: pw };
}
