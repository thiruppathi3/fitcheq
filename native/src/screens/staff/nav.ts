// The staff menu, ported from NAV_T and NAV_A in js/staff.js. Each entry is [route name, label, icon].
// The route name is the menu label written as a web address, and the page's address is /staff/<name> (lib/paths.ts): "Client performance" is
// /staff/client-performance. The one exception is the owner's phone tab "Performance" (the Trainer performance page): the full name does not fit under
// the icon. The phone tabs of the other pages use the full label.
import { staffPath } from '@/lib/paths';
import type { IconName } from '@/ui/Icon';

export type NavItem = readonly [name: string, label: string, icon: IconName];

export const NAV_TRAINER: readonly NavItem[] = [['today', 'Today', 'home'], ['members', 'Members', 'users'], ['client-performance', 'Client performance', 'progress'], ['diets', 'Diets', 'diet'], ['workouts', 'Workouts', 'workout'], ['gym', 'Gym', 'gym']];
const OWNER_ALL: readonly NavItem[] = [
  ['business', 'Business', 'home'], ['members', 'Members', 'users'], ['client-performance', 'Client performance', 'progress'], ['trainer-performance', 'Trainer performance', 'chart'], ['trainers', 'Trainers', 'star'], ['fee-plans', 'Fee plans', 'bill'],
  ['gym-profile', 'Gym profile', 'clock'], ['facilities', 'Facilities', 'gym'], ['diets', 'Diets', 'diet'], ['workouts', 'Workouts', 'workout'], ['events', 'Events', 'calendar'], ['messages', 'Messages', 'bell'],
];
// Events and Messages are switched off for now in every app (web, Android, iOS): they are not in the menu or the sidebar. The pages and routes are
// still there, so to bring them back, take their names out of this list.
export const SWITCHED_OFF: readonly string[] = ['events', 'messages'];
export const NAV_OWNER: readonly NavItem[] = OWNER_ALL.filter((n) => !SWITCHED_OFF.includes(n[0]));
// The pages only the owner may open: every owner page that is not also a trainer page. The staff layout refuses them to a trainer, so a typed address,
// a reload or a shared link cannot reach them (the menu hiding them is not enough). Built from the two menus so the lists cannot drift apart.
export const OWNER_ONLY: readonly string[] = OWNER_ALL.map((n) => n[0]).filter((n) => !NAV_TRAINER.some((t) => t[0] === n));
// Who may open a staff page: only the pages in that person's own menu (and so in their tab bar). The staff layout turns every other address away to
// the person's first page. So a trainer is refused the owner's pages, the owner is refused the trainer's Today page, and nobody can open Events or
// Messages while they are switched off.
export const canOpen = (name: string, isAdmin: boolean): boolean => navFor(isAdmin).some((n) => n[0] === name);
export const navFor = (isAdmin: boolean): readonly NavItem[] => (isAdmin ? NAV_OWNER : NAV_TRAINER);

// On phones the staff app has the member app's bottom tab bar for the pages used most, and the slide-out menu on the left for the rest.
// The routes and pages are the same as in the lists above; only where the entry sits is different. Tab names are short so they fit under the icon.
// There are four tabs, and the first is the page a person lands on (homeFor).
export const TABS_TRAINER: readonly NavItem[] = [['today', 'Today', 'today'], ['members', 'Members', 'users'], ['diets', 'Diets', 'diet'], ['workouts', 'Workouts', 'workout']];
export const TABS_OWNER: readonly NavItem[] = [['business', 'Business', 'chart'], ['members', 'Members', 'users'], ['trainer-performance', 'Performance', 'progress'], ['trainers', 'Trainers', 'star']];
export const tabsFor = (isAdmin: boolean): readonly NavItem[] => (isAdmin ? TABS_OWNER : TABS_TRAINER);
// the menu entries that are not tabs, in the order of the full menu
export const menuFor = (isAdmin: boolean): readonly NavItem[] => navFor(isAdmin).filter((n) => !tabsFor(isAdmin).some((t) => t[0] === n[0]));
// every staff page name, for the tab navigator (pages that are not tabs are hidden from the bar but can still be opened)
export const STAFF_ROUTES: readonly string[] = [...new Set([...OWNER_ALL, ...NAV_TRAINER].map((n) => n[0]))]; // includes the switched-off pages, so they stay out of the tab bar
// where each person lands after signing in: the owner on Business, a trainer on Today
export const homeFor = (isAdmin: boolean): string => staffPath(navFor(isAdmin)[0][0]);
