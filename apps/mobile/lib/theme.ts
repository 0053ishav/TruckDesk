import { useColorScheme } from 'react-native';

// Shared semantic palette for every mobile screen and color scheme.
export const APP_THEME_TOKENS = {
  light: {
    page: '#F5F8FF',
    surface: '#FFFFFF',
    subtle: '#EAF1FF',
    input: '#F8FAFF',
    text: '#24344D',
    heading: '#12233F',
    muted: '#5C6F89',
    faint: '#71839B',
    line: '#D9E4F2',
    primary: '#2563EB',
    primaryText: '#FFFFFF',
    success: '#15803D',
    warning: '#B45309',
    danger: '#B91C1C',
  },
  dark: {
    page: '#081525',
    surface: '#10243A',
    subtle: '#18324D',
    input: '#0E2034',
    text: '#E4EEFF',
    heading: '#F4F8FF',
    muted: '#B1C3DA',
    faint: '#93A9C4',
    line: '#29415F',
    primary: '#77B5FF',
    primaryText: '#07182A',
    success: '#72D6A0',
    warning: '#FFB86B',
    danger: '#FF8F91',
  },
} as const;

export function useAppTheme() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return { ...APP_THEME_TOKENS[isDark ? 'dark' : 'light'], isDark };
}
