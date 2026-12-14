// Account deletion requests (FIT-123): how long the person is told it takes, and how old a request is for the owner's list.
import { fmt } from './dates';

export const DELETION_DAYS = 7;   // what the person is promised; nothing is deleted automatically, the owner removes the account

const DAY = 86_400_000;
export const daysSince = (iso: string, now: Date = new Date()): number => Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));
// a request nobody has acted on for the full 7 days
export const isOverdue = (iso: string, now: Date = new Date()): boolean => daysSince(iso, now) >= DELETION_DAYS;
export const requestedAgo = (iso: string, now: Date = new Date()): string => { const d = daysSince(iso, now); return d === 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago'; };
export const requestedOn = (iso: string): string => fmt(new Date(iso), true);
