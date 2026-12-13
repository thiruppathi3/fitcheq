import { Redirect } from 'expo-router';
import { homeFor } from '@/screens/staff/nav';
import { useStaff } from '@/screens/staff/StaffContext';

// the owner lands on Business, a trainer on Today
/** @step Send the owner or trainer to their first page  @layer client */
export default function StaffHome() {
  const { isAdmin } = useStaff();
  // @outcome ok The Business overview opens  @for Owner
  // @outcome ok The trainer's Today opens  @for Trainer
  return <Redirect href={homeFor(isAdmin) as never} />;
}
