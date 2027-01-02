import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import type { AssistantScope } from '@/core/assistantCommand';
import { useTheme } from '@/state/theme';
import { NativePanel } from './NativePanel';
import { GlassControl, Glyph, usePalette } from './primitives';
import { EditorNotice } from './EditorNotice';

const mark = require('../../assets/images/onboarding/press.png');
const scopes = [['clip', 'Selected clip'], ['range', 'Range'], ['project', 'Project']] as const;

export function AssistantPanel({ visible, scope, selected, visual, hasAudio, canSplit, detail, value, busy, notice, range, hasTimeline, onRange, onScope, onChange, onSend, onClose }: {
  visible: boolean; scope: AssistantScope; selected: boolean; visual: boolean; hasAudio: boolean; canSplit: boolean;
  detail: string; value: string; busy: boolean; notice: string; range: [string, string]; hasTimeline: boolean;
  onRange: (value: [string, string]) => void;
  onScope: (scope: AssistantScope) => void; onChange: (value: string) => void; onSend: () => void; onClose: () => void;
}) {
  const ios = Platform.OS === 'ios', c = usePalette(), { dark } = useTheme();
  const { height } = useWindowDimensions();
  const [reduceMotion, setReduceMotion] = useState(true);
  const halo = useRef(new Animated.Value(.13)).current;
  useEffect(() => {
    if (!visible) return;
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active) setReduceMotion(value); }).catch(() => {});
    const watch = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { active = false; watch.remove(); };
  }, [visible]);
  useEffect(() => {
    if (!visible || reduceMotion) return;
    const options = { duration: 1350, easing: Easing.inOut(Easing.ease), useNativeDriver: true };
    const pulse = Animated.loop(Animated.sequence([
      Animated.timing(halo, { ...options, toValue: .38 }),
      Animated.timing(halo, { ...options, toValue: .13 }),
    ]));
    pulse.start();
    return () => { pulse.stop(); halo.setValue(.13); };
  }, [halo, reduceMotion, visible]);
  const chips = [
    ...(selected && canSplit ? ['Split at the playhead'] : []),
    ...(selected && hasAudio ? ['Mute this clip'] : []),
    ...(selected && visual ? ['Increase brightness'] : []),
  ];
  return <NativePanel visible={visible} onDismiss={onClose} fraction={.67}>
    <View style={{ backgroundColor: c.panel, paddingHorizontal: 17, paddingBottom: 13 }}>
      <View style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center' }}>
        {ios && <GlassControl style={{ borderRadius: 24 }}><Glyph label="Close assistant" icon="close" onPress={onClose} /></GlassControl>}
        <Text accessibilityRole="header" style={{ flex: 1, marginEnd: ios ? 48 : 0, textAlign: ios ? 'center' : 'left', color: c.text, fontSize: ios ? 17 : 22, fontWeight: ios ? '600' : '400' }}>Talk to AI</Text>
        {!ios && <Glyph label="Close assistant" icon="close" onPress={onClose} />}
      </View>
      <ScrollView style={{ maxHeight: height * .58 }} contentContainerStyle={{ gap: 13, paddingTop: 8, paddingBottom: 8 }}
        automaticallyAdjustKeyboardInsets={ios} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', gap: 10, paddingBottom: 6 }}>
          <Image source={mark} style={{ width: 38, height: 38 }} resizeMode="contain" accessible={false} />
          <Text style={{ color: c.text, fontSize: 23, fontWeight: ios ? '700' : '500', textAlign: 'center' }}>What should change?</Text>
        </View>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', borderRadius: ios ? 22 : 0, backgroundColor: ios ? c.track : 'transparent', borderBottomWidth: ios ? 0 : .5, borderColor: c.line }}>
          {scopes.filter(([key]) => key === 'project' || key === 'clip' && selected || key === 'range' && hasTimeline).map(([key, title]) => {
            const active = scope === key, disabled = busy;
            return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={() => onScope(key)}
              style={{ flex: 1, minHeight: 43, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 3, borderRadius: 22,
                backgroundColor: ios && active ? c.bg : 'transparent', opacity: disabled && !active ? .52 : 1 }}>
              <Text numberOfLines={2} style={{ textAlign: 'center', color: active && !ios ? c.blue : c.text, fontWeight: active ? '600' : '400', fontSize: 13 }}>{title}</Text>
              {!ios && active && <View style={{ position: 'absolute', bottom: 0, width: '65%', height: 3, borderRadius: 2, backgroundColor: c.blue }} />}
            </Pressable>;
          })}
        </View>
        {scope === 'range' ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          {([0, 1] as const).map(i => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput accessibilityLabel={i === 0 ? 'Start seconds' : 'End seconds'} keyboardType="decimal-pad" editable={!busy} value={range[i]}
              onChangeText={value => onRange(i === 0 ? [value, range[1]] : [range[0], value])}
              style={{ width: 80, paddingHorizontal: 12, minHeight: 44, backgroundColor: c.bg, color: c.text, borderRadius: ios ? 12 : 5, borderColor: c.line, borderWidth: .5 }} />
            <Text style={{ color: c.muted }}>{i === 0 ? 'to' : 's'}</Text>
          </View>)}
        </View> : <Text numberOfLines={1} style={{ color: c.muted, textAlign: 'center', fontSize: 14 }}>{detail}</Text>}
        <View style={{ backgroundColor: c.bg, borderColor: '#1BAAFF', borderWidth: 1, borderRadius: 21, padding: 12, minHeight: 128 }}>
          {!reduceMotion && <Animated.View pointerEvents="none" style={{ position: 'absolute', top: -2, left: -2, right: -2, bottom: -2,
            borderWidth: 1, borderColor: '#1BAAFF', borderRadius: 22, opacity: halo }} />}
          <TextInput multiline editable={!busy} accessibilityLabel="Describe one edit" placeholder="Describe one edit…" placeholderTextColor={c.muted}
            value={value} onChangeText={onChange} maxLength={700} textAlignVertical="top" style={{ color: c.text, fontSize: 16, padding: 3, minHeight: 65 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: c.muted, fontSize: 13 }}>On device · Free</Text>
            <View style={{ backgroundColor: ios ? '#1BAAFF' : c.blue, borderRadius: 24, opacity: value.trim() ? 1 : .48 }}>
              <Glyph label="Apply one edit" icon="arrow-up" disabled={!value.trim() || busy} onPress={onSend} color={ios ? '#032439' : c.onPrimary} />
            </View>
          </View>
        </View>
        {!!chips.length && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {chips.map(chip => <Pressable key={chip} accessibilityRole="button" disabled={busy} onPress={() => { onScope('clip'); onChange(chip); }}
            style={{ minHeight: 43, justifyContent: 'center', paddingHorizontal: 12, borderRadius: ios ? 22 : 8, backgroundColor: ios ? (dark ? c.track : c.bg) : 'transparent', borderWidth: ios && !dark ? 0 : .5, borderColor: c.line }}>
            <Text style={{ color: ios ? c.text : c.blue, fontSize: 13, fontWeight: '500' }}>{chip}</Text>
          </Pressable>)}
        </ScrollView>}
        <Text style={{ color: c.muted, lineHeight: 19, paddingHorizontal: 3 }}>One tool per free request.</Text>
      </ScrollView>
      <EditorNotice message={notice} />
    </View>
  </NativePanel>;
}
