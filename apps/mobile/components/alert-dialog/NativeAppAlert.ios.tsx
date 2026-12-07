import { useEffect } from 'react';
import { Alert } from 'react-native';

import type { NativeAppAlertProps } from './types';

export default function NativeAppAlert({ options, onDismiss }: NativeAppAlertProps) {
  useEffect(() => {
    if (!options) return;

    const actions = options.actions?.length
      ? options.actions
      : [{ label: 'OK' }];

    Alert.alert(
      options.title,
      options.message,
      actions.map((action) => ({
        text: action.label,
        style: action.style === 'default' ? undefined : action.style,
        onPress: () => {
          onDismiss();
          action.onPress?.();
        },
      })),
      { cancelable: true, onDismiss },
    );
  }, [options, onDismiss]);

  return null;
}
