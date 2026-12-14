// The staff menu, ported from NAV_T and NAV_A in js/staff.js. Each entry is [route name, label, icon].
// The member app already uses the URLs /today and /workouts, so the staff pages with those labels are /daily and /library. That way a
// reload or a shared link on a staff page opens the staff page and not the member one.
import type { IconName } from '@/ui/Icon';

export type NavItem = readonly [name: string, label: string, icon: IconName];

export const NAV_TRAINER: readonly NavItem[] = [['daily', 'Today', 'home'], ['members', 'Members', 'users'], ['cperf', 'Client performance', 'progress'], ['templates', 'Diet templates', 'diet'], ['library', 'Workouts', 'workout'], ['gym', 'Gym', 'gym']];
const OWNER_ALL: readonly NavItem[] = [
  ['overview', 'Business', 'home'], ['members', 'Members', 'users'], ['cperf', 'Client performance', 'progress'], ['tperf', 'Trainer performance', 'chart'], ['trainers', 'Trainers', 'star'], ['fees', 'Fee plans', 'bill'],
  ['gymprofile', 'Gym and hours', 'clock'], ['facilities', 'Facilities', 'gym'], ['templates', 'Diet templates', 'diet'], ['library', 'Workouts', 'workout'], ['events', 'Events', 'calendar'], ['messages', 'Messages', 'bell'],
];
// Events and Messages are switched off for now in every app (web, Android, iOS): they are not in the menu or the sidebar. The pages and routes are
// still there, so to bring them back, take their names out of this list.
const SWITCHED_OFF: readonly string[] = ['events', 'messages'];
export const NAV_OWNER: readonly NavItem[] = OWNER_ALL.filter((n) => !SWITCHED_OFF.includes(n[0]));
export const navFor = (isAdmin: boolean): readonly NavItem[] => (isAdmin ? NAV_OWNER : NAV_TRAINER);

// On phones the staff app has the member app's bottom tab bar for the pages used most, and the slide-out menu on the left for the rest.
// The routes and pages are the same as in the lists above; only where the entry sits is different. Tab names are short so they fit under the icon.
export const TABS_TRAINER: readonly NavItem[] = [['members', 'Members', 'users'], ['daily', 'Today', 'today'], ['templates', 'Diet', 'diet'], ['library', 'Workouts', 'workout'], ['gym', 'Gym', 'gym']];
export const TABS_OWNER: readonly NavItem[] = [['overview', 'Business', 'chart'], ['members', 'Members', 'users'], ['tperf', 'Performance', 'star'], ['facilities', 'Facilities', 'gym']];
export const tabsFor = (isAdmin: boolean): readonly NavItem[] => (isAdmin ? TABS_OWNER : TABS_TRAINER);
// the menu entries that are not tabs, in the order of the full menu
export const menuFor = (isAdmin: boolean): readonly NavItem[] => navFor(isAdmin).filter((n) => !tabsFor(isAdmin).some((t) => t[0] === n[0]));
// every staff page name, for the tab navigator (pages that are not tabs are hidden from the bar but can still be opened)
export const STAFF_ROUTES: readonly string[] = [...new Set([...OWNER_ALL, ...NAV_TRAINER].map((n) => n[0]))]; // includes the switched-off pages, so they stay out of the tab bar
// where each person lands after signing in: the owner on Business, a trainer on Today
export const homeFor = (isAdmin: boolean): string => '/' + navFor(isAdmin)[0][0];
