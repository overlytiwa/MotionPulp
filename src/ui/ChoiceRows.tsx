import { MaterialIcons } from '@expo/vector-icons';
import { SymbolView } from 'expo-symbols';
import { Platform, Pressable, Text, View } from 'react-native';
import { useTheme } from '@/state/theme';
import { usePalette } from './primitives';

export function ChoiceRows({ values, selected, onChoice, sheet = false }: {
  values: readonly string[]; selected: string; onChoice: (value: string) => void; sheet?: boolean;
}) {
  const c = usePalette(), { dark } = useTheme(), ios = Platform.OS === 'ios';
  return <View accessibilityRole="radiogroup" style={ios || sheet ? {
    borderRadius: ios ? 21 : 15, overflow: 'hidden', backgroundColor: ios && dark ? c.surface : c.bg,
  } : undefined}>
    {values.map((value, index) => {
      const active = value === selected;
      return <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => onChoice(value)}
        style={{ minHeight: ios ? 51 : 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          paddingHorizontal: ios || sheet ? 16 : 4, borderTopWidth: index > 0 && (ios || sheet) ? .5 : 0, borderColor: c.line }}>
        <Text style={{ color: active && sheet ? c.blue : c.text, fontSize: 16, flex: 1, fontWeight: active && sheet ? '600' : '400' }}>{value}</Text>
        {ios && active ? <SymbolView name="checkmark" size={17} tintColor={c.blue} /> :
          !ios && (active || !sheet) ? <MaterialIcons name={sheet ? 'check' : active ? 'radio-button-checked' : 'radio-button-unchecked'} size={22} color={active ? c.blue : c.muted} /> : null}
      </Pressable>;
    })}
  </View>;
}
