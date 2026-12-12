import { useColorScheme } from 'react-native';

export const APP_THEME_TOKENS = {
  light: {
    page: '#F4F6F9', surface: '#FFFFFF', subtle: '#F1F4F8', input: '#FBFCFD',
    text: '#172B45', heading: '#14243A', muted: '#718096', faint: '#8290A3',
    line: '#E5EAF0', primary: '#244C75', primaryText: '#FFFFFF',
    success: '#1D6A4B', danger: '#A52D2D',
  },
  dark: {
    page: '#0B1421', surface: '#111E2E', subtle: '#18283A', input: '#0D1927',
    text: '#E4EBF3', heading: '#E4EBF3', muted: '#9AABC0', faint: '#8799AD',
    line: '#29394B', primary: '#315F91', primaryText: '#FFFFFF',
    success: '#26724E', danger: '#F08B84',
  },
} as const;

export function useAppTheme() {
  const scheme = useColorScheme();
  return APP_THEME_TOKENS[scheme === 'dark' ? 'dark' : 'light'];
}
