import { Dimensions, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { setPreference, useTheme } from '@/state/theme';
import { usePalette } from '@/ui/primitives';

const press = require('../../assets/images/onboarding/press.png');
const portrait = require('../../assets/images/onboarding/portrait.jpg');
const wave = require('../../assets/images/onboarding/wave.jpg');
const water = require('../../assets/images/onboarding/water.jpg');

export default function Welcome() {
  const router = useRouter();
  const c = usePalette();
  const { dark } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const height = Dimensions.get('screen').height;
  const android = Platform.OS === 'android';
  const compact = height <= 740;
  const glass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const artHeight = android
    ? Math.min(408, Math.max(180, height * (compact ? .32 : .39)))
    : Math.min(363, Math.max(compact ? 191 : 223, height * (compact ? .33 : .362)));
  const titleSize = android
    ? compact ? 36 : Math.min(49, Math.max(36, width * .112))
    : Math.min(46, Math.max(34, width * .104));
  const imageBorder = dark ? c.bg : '#FFFFFF';

  function start() {
    setPreference('welcomed', 'yes');
    router.replace('/(tabs)');
  }

  const button = <Pressable accessibilityRole="button" onPress={start}
    style={{ minHeight: android ? 48 : 55, paddingHorizontal: 24, flexDirection: 'row', gap: 13, justifyContent: 'center',
      alignItems: 'center', backgroundColor: glass ? 'transparent' : android ? c.blue : '#1BAAFF', borderRadius: 28 }}>
    <Text style={{ color: android ? c.onPrimary : '#032439', fontSize: android ? 15 : 17, fontWeight: '600' }}>{android ? 'Get started' : 'Get Started'}</Text>
    {android && <MaterialIcons name="arrow-forward" size={21} color={c.onPrimary} />}
  </Pressable>;

  return <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentInsetAdjustmentBehavior="never"
    contentContainerStyle={{ flexGrow: 1, paddingTop: android ? compact ? 9 : 26 : compact ? 10 : 21,
      paddingHorizontal: android ? 24 : 0, paddingBottom: bottom + (android ? 16 : 21) }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: android ? 'flex-start' : 'center', gap: 5 }}>
      <Image accessible={false} source={press} contentFit="contain" style={{ width: android ? 42 : 39, height: android ? 42 : 39, marginStart: android ? -6 : 0 }} />
      <Text style={{ color: c.text, fontSize: android ? 23 : 22, fontWeight: '700', letterSpacing: android ? -.9 : -1.03 }}>MotionPulp</Text>
    </View>

    {android ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: 'row', height: artHeight, gap: 7, marginTop: height * (compact ? .03 : .05) }}>
      <Image accessible={false} source={portrait} contentFit="cover"
        style={{ flex: 1.5, borderTopLeftRadius: 110, borderTopRightRadius: 110, borderBottomLeftRadius: 22, borderBottomRightRadius: 22 }} />
      <View style={{ flex: 1, gap: 7 }}>
        <Image accessible={false} source={wave} contentFit="cover" style={{ flex: 1, borderRadius: '50%' }} />
        <Image accessible={false} source={water} contentFit="cover"
          style={{ flex: 1, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomLeftRadius: 20, borderBottomRightRadius: 80 }} />
      </View>
    </View> : <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ height: artHeight, marginTop: height * (compact ? .04 : .066), alignItems: 'center', justifyContent: 'center' }}>
      <Image accessible={false} source={wave} contentFit="cover"
        style={{ position: 'absolute', width: '47%', height: '81%', left: '-4.4%', borderRadius: width * .067, transform: [{ rotate: '-12deg' }] }} />
      <Image accessible={false} source={water} contentFit="cover" contentPosition={{ left: '73%', top: '50%' }}
        style={{ position: 'absolute', width: '47%', height: '81%', right: '-4.4%', borderRadius: width * .067, transform: [{ rotate: '12deg' }] }} />
      <View style={{ width: '57.5%', height: '100%', borderRadius: width * .086, backgroundColor: imageBorder,
        padding: 3, shadowColor: '#202B41', shadowOpacity: .22, shadowOffset: { width: 0, height: 8 }, shadowRadius: 12 }}>
        <Image accessible={false} source={portrait} contentFit="cover" style={{ flex: 1, borderRadius: width * .086 - 3 }} />
      </View>
    </View>}

    <View style={{ marginTop: height * (android ? compact ? .03 : .05 : compact ? .04 : .057),
      marginBottom: android ? 18 : 20, paddingHorizontal: android ? 0 : 20 }}>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: titleSize, lineHeight: titleSize * (android ? 1.09 : 1.055),
        fontWeight: android ? '500' : '700', letterSpacing: android ? -1 : -1.95, textAlign: android ? 'left' : 'center', includeFontPadding: false }}>
        {'Edit in your\nown words' + (android ? '' : '.')}
      </Text>
      <Text style={{ color: c.muted, fontSize: compact ? 16 : 17, lineHeight: android ? compact ? 21 : 25 : 23,
        letterSpacing: android ? .05 : -.46, marginTop: compact ? 10 : 17, textAlign: android ? 'left' : 'center',
        alignSelf: android ? 'flex-start' : 'center', maxWidth: android ? undefined : 337 }}>
        Ask for a tighter cut or add captions, then fine-tune every frame by hand.
      </Text>
    </View>

    <View style={{ marginTop: 'auto', alignSelf: android ? 'flex-end' : 'stretch', marginHorizontal: android ? 0 : 20 }}>
      {glass ? <GlassView colorScheme={dark ? 'dark' : 'light'} isInteractive tintColor="#1BAAFF" style={{ borderRadius: 28 }}>{button}</GlassView> : button}
    </View>
  </ScrollView>;
}
