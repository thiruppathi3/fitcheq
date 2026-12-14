// Design tokens copied from style.css :root so the new app looks the same as the current web app.
export const colors = {
  bg: '#ffffff', surface: '#f2f2f7', surface2: '#e5e5ea', line: '#e5e5ea',
  fg: '#161616', muted: '#6e6e73', faint: '#a1a1a6',
  ok: '#2a9d4a', okSoft: '#e6f5ea', no: '#d9443a', noSoft: '#fdecea', noTint: '#fff6f5', wa: '#b26b07', waSoft: '#fdf3dc', ac: '#1f63c6', acSoft: '#e8f0fc',
} as const;

export const fonts = {
  regular: 'Inter_400Regular', medium: 'Inter_500Medium', semibold: 'Inter_600SemiBold', bold: 'Inter_700Bold', extrabold: 'Inter_800ExtraBold',
} as const;

// the same breakpoints as style.css: staff sidebar from 900 px up; narrow phone layout below 520 px
// tables become cards below 600 px, the follow-up panel and stat rows stack below 640 px
export const breakpoints = { wide: 900, stack: 640, table: 600, narrow: 520 } as const;

// font family by CSS weight, so code can say fw[600] like the stylesheet says font-weight: 600
export const fw = { 400: fonts.regular, 500: fonts.medium, 600: fonts.semibold, 700: fonts.bold, 800: fonts.extrabold } as const;
