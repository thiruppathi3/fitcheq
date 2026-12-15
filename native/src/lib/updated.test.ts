import { updatedAgo } from './updated';
import { canLog } from './logWindow';

const NOW = new Date(2026, 11, 6, 10, 0, 0).getTime();
describe('updatedAgo', () => {
  test('says just now, minutes, then hours', () => {
    expect(updatedAgo(0, NOW)).toBe('Not updated yet');
    expect(updatedAgo(NOW - 20_000, NOW)).toBe('Updated just now');
    expect(updatedAgo(NOW - 3 * 60_000, NOW)).toBe('Updated 3 min ago');
    expect(updatedAgo(NOW - 59 * 60_000, NOW)).toBe('Updated 59 min ago');
    expect(updatedAgo(NOW - 60 * 60_000, NOW)).toBe('Updated 1 hour ago');
    expect(updatedAgo(NOW - 3 * 3_600_000, NOW)).toBe('Updated 3 hours ago');
  });
});
describe('canLog', () => {
  const t = new Date(2026, 11, 6);
  test('today and the 3 days before it, nothing else', () => {
    for (const d of ['2026-12-06', '2026-12-05', '2026-12-04', '2026-12-03']) expect(canLog(d, t)).toBe(true);
    for (const d of ['2026-12-02', '2026-12-07', '2026-11-01']) expect(canLog(d, t)).toBe(false);
  });
});
