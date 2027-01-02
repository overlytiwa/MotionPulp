import { Text, View } from 'react-native';
import { useTheme } from '@/state/theme';

export function EditorNotice({ message, bottom = 80 }: { message: string; bottom?: number }) {
  const { dark } = useTheme();
  if (!message) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', zIndex: 90, alignSelf: 'center', bottom, maxWidth: '92%', paddingHorizontal: 17,
    paddingVertical: 11, borderRadius: 21, backgroundColor: dark ? '#F0F2FA' : '#1A1C23ED', elevation: 3,
    shadowColor: '#000000', shadowOpacity: .13, shadowRadius: 7, shadowOffset: { width: 0, height: 3 } }}>
    <Text accessibilityLiveRegion="polite" style={{ color: dark ? '#141620' : '#FFFFFF', textAlign: 'center', fontSize: 14, fontWeight: '500' }}>{message}</Text>
  </View>;
}
