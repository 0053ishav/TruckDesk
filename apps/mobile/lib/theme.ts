import { useColorScheme } from 'react-native';

// Kept in sync with the web workspace semantic palette.
export const APP_THEME_TOKENS = {
  light: {
    page: '#F3F5F7', surface: '#FFFFFF', subtle: '#EDF1F4', input: '#FFFFFF',
    text: '#334B5E', heading: '#10283D', muted: '#52697D', faint: '#5F7485',
    line: '#DFE6EB', primary: '#244C75', primaryText: '#FFFFFF',
    success: '#1D6A4B', warning: '#A14D25', danger: '#A52D2D',
  },
  dark: {
    page: '#0D1722', surface: '#142231', subtle: '#1C3042', input: '#101D2A',
    text: '#DCE6EE', heading: '#F0F5F8', muted: '#B4C1CC', faint: '#A3B4C2',
    line: '#2A3D4E', primary: '#83ABC9', primaryText: '#10283D',
    success: '#7CC69A', warning: '#F0A36B', danger: '#ED9292',
  },
} as const;

export function useAppTheme() {
  const scheme = useColorScheme();
  return APP_THEME_TOKENS[scheme === 'dark' ? 'dark' : 'light'];
}
