import { Host } from '@expo/ui';
import {
  AlertDialog,
  Text,
  TextButton,
} from '@expo/ui/jetpack-compose';

import type { AppAlertAction, NativeAppAlertProps } from './types';

export default function NativeAppAlert({ options, onDismiss }: NativeAppAlertProps) {
  if (!options) return null;

  const actions: AppAlertAction[] = options.actions?.length
    ? options.actions.slice(0, 2)
    : [{ label: 'OK' }];

  const cancelAction = actions.find((action) => action.style === 'cancel');
  const confirmAction = actions.find((action) => action !== cancelAction) ?? actions[0];
  const secondaryAction = cancelAction
    ?? (actions.length > 1 ? actions[1] : undefined);

  function runAction(action: AppAlertAction) {
    onDismiss();
    action.onPress?.();
  }

  return (
    <Host matchContents>
      <AlertDialog
        onDismissRequest={onDismiss}
        colors={{
          containerColor: '#FFFFFF',
          titleContentColor: '#14243A',
          textContentColor: '#53657A',
        }}
      >
        <AlertDialog.Title>
          <Text>{options.title}</Text>
        </AlertDialog.Title>
        {options.message ? (
          <AlertDialog.Text>
            <Text>{options.message}</Text>
          </AlertDialog.Text>
        ) : null}
        <AlertDialog.ConfirmButton>
          <TextButton onClick={() => runAction(confirmAction)}>
            <Text color={confirmAction.style === 'destructive' ? '#B3261E' : confirmAction.style === 'cancel' ? '#718096' : '#244C75'}>{confirmAction.label}</Text>
          </TextButton>
        </AlertDialog.ConfirmButton>
        {secondaryAction ? (
          <AlertDialog.DismissButton>
            <TextButton onClick={() => runAction(secondaryAction)}>
              <Text color={secondaryAction.style === 'destructive' ? '#B3261E' : secondaryAction.style === 'cancel' ? '#718096' : '#244C75'}>{secondaryAction.label}</Text>
            </TextButton>
          </AlertDialog.DismissButton>
        ) : null}
      </AlertDialog>
    </Host>
  );
}
