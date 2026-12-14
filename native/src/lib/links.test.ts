// The #as=owner link of the walkthrough page: the app moves to /login before the sign-in screen reads the address.
const load = (hash: string) => {
  const location = { hash, pathname: '/' };
  Object.defineProperty(globalThis, 'window', { value: { location, history: { replaceState: () => { location.hash = ''; } } }, configurable: true, writable: true });
  let links!: typeof import('./links');
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { OS: 'web' } }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    links = require('./links');
  });
  return { links, location };
};
const realWindow = (globalThis as { window?: unknown }).window;
afterEach(() => { Object.defineProperty(globalThis, 'window', { value: realWindow, configurable: true, writable: true }); jest.dontMock('react-native'); });

test('#as= is still known after the address has changed', () => {
  const { links, location } = load('#as=owner');
  location.hash = '';
  expect(links.asFromLocation()).toBe('owner');
});
test('without the link nothing is pre-filled', () => {
  expect(load('').links.asFromLocation()).toBeNull();
  expect(load('#preview=member').links.asFromLocation()).toBeNull();
});

test('FIT-123: #preview=owner&requests asks for the sample deletion requests; the plain link does not', () => {
  expect(load('#preview=owner&requests').links.sampleRequestsFromLocation()).toBe(true);
  expect(load('#preview=owner').links.sampleRequestsFromLocation()).toBe(false);
  expect(load('#preview=owner&requests').links.previewFromLocation()).toBe('owner');
  expect(load('').links.sampleRequestsFromLocation()).toBe(false);
});
