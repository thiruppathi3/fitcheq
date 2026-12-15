// "Updated 3 min ago": how long ago a screen's figures were fetched, in plain words.
export function updatedAgo(at: number, now: number = Date.now()): string {
  const min = Math.floor(Math.max(0, now - at) / 60000);
  if (!at) return 'Not updated yet';
  if (min < 1) return 'Updated just now';
  if (min < 60) return 'Updated ' + min + ' min ago';
  const h = Math.floor(min / 60);
  return 'Updated ' + h + (h === 1 ? ' hour' : ' hours') + ' ago';
}
