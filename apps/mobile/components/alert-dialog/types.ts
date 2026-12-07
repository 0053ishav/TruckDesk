export type AppAlertActionStyle = 'default' | 'cancel' | 'destructive';

export type AppAlertAction = {
  label: string;
  style?: AppAlertActionStyle;
  onPress?: () => void;
};

export type AppAlertOptions = {
  title: string;
  message?: string;
  actions?: AppAlertAction[];
};

export type NativeAppAlertProps = {
  options: AppAlertOptions | null;
  onDismiss: () => void;
};
