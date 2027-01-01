import { Platform } from 'react-native';
import { AndroidHaptics, performAndroidHapticsAsync, selectionAsync } from 'expo-haptics';

export function editorHaptic(kind: 'tick' | 'confirm' = 'tick') {
  const response = Platform.OS === 'android'
    ? performAndroidHapticsAsync(kind === 'confirm' ? AndroidHaptics.Confirm : AndroidHaptics.Segment_Tick)
    : selectionAsync();
  void response.catch(() => {});
}
