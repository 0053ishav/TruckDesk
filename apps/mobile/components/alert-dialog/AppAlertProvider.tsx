import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import NativeAppAlert from './NativeAppAlert';
import type { AppAlertOptions } from './types';

type AppAlertContextValue = {
  showAlert: (options: AppAlertOptions) => void;
};

const AppAlertContext = createContext<AppAlertContextValue | null>(null);

export function AppAlertProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<AppAlertOptions | null>(null);

  const showAlert = useCallback((nextOptions: AppAlertOptions) => {
    setOptions(nextOptions);
  }, []);

  const dismissAlert = useCallback(() => {
    setOptions(null);
  }, []);

  const contextValue = useMemo(() => ({ showAlert }), [showAlert]);

  return (
    <AppAlertContext.Provider value={contextValue}>
      {children}
      <NativeAppAlert options={options} onDismiss={dismissAlert} />
    </AppAlertContext.Provider>
  );
}

export function useAppAlert() {
  const context = useContext(AppAlertContext);

  if (!context) {
    throw new Error('useAppAlert must be used within AppAlertProvider.');
  }

  return context;
}
