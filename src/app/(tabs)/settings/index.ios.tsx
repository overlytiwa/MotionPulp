import { useCallback, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Form, Host, HStack, Image as Symbol, Section, Spacer, Text as NativeText, Toggle, VStack } from '@expo/ui/swift-ui';
import { alignmentGuide, background, buttonStyle, cornerRadius, disabled, font, foregroundStyle, frame, listRowBackground, listRowInsets, listRowSeparator, listRowSeparatorTint, listSectionSpacing, scrollContentBackground, tint } from '@expo/ui/swift-ui/modifiers';
import type { SFSymbol } from 'sf-symbols-typescript';
import { LOCAL_MODELS } from '@/core/modelCatalog';
import { installedModel, modelStorageUsed, selectedModel } from '@/core/modelFiles';
import { getPreference, setPreference, useTheme } from '@/state/theme';
import { usePalette } from '@/ui/primitives';
import { RNHostView } from '@expo/ui/swift-ui';

const PRESS = require('../../../../assets/images/onboarding/press.png');

export default function Settings() {
  const router = useRouter(), c = usePalette(), { mode, dark } = useTheme();
  const [, refresh] = useState(0);
  useFocusEffect(useCallback(() => { refresh(value => value + 1); }, []));
  const model = selectedModel();
  const canAnalyze = !!model && installedModel(model);
  const storage = LOCAL_MODELS.reduce((total, item) => total + modelStorageUsed(item), 0);
  const group = dark ? c.surface : c.bg;
  const page = dark ? c.bg : c.surface;
  const section = (title: string) => <NativeText modifiers={[font({ textStyle: 'footnote' }), foregroundStyle(c.muted)]}>{title}</NativeText>;
  const go = (name: string) => router.push({ pathname: '/settings/[name]', params: { name } });
  const rowModifiers = [listRowBackground(group), listRowSeparatorTint(c.line), alignmentGuide('listRowSeparatorLeading', 41), listRowInsets({ leading: 16, trailing: 14, top: 8, bottom: 8 })];
  const icon = (name: SFSymbol, color: string) => <Symbol systemName={name} size={16} color="#FFFFFF" modifiers={[frame({ width: 29, height: 29 }), background(color), cornerRadius(8)]} />;
  const mark = <RNHostView matchContents><Image accessible={false} source={PRESS} resizeMode="contain" style={{ width: 29, height: 29 }} /></RNHostView>;
  const valueText = (value: string) => <NativeText modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(c.muted)]}>{value}</NativeText>;
  const row = (title: string, symbol: SFSymbol, color: string, value?: string) => <Button onPress={() => go(title)} modifiers={[buttonStyle('plain'), ...rowModifiers]}>
    <HStack spacing={11}>
      {title === 'MotionPulp Pro' ? mark : icon(symbol, color)}
      <NativeText modifiers={[font({ textStyle: 'body' }), foregroundStyle(c.text)]}>{title}</NativeText>
      <Spacer minLength={4} />
      {value && valueText(value)}
      <Symbol systemName="chevron.right" size={12} color={c.muted} />
    </HStack>
  </Button>;
  return <View style={{ flex: 1, backgroundColor: page }}>
    <Text accessibilityRole="header" style={{ color: c.text, fontSize: 34, fontWeight: '700', letterSpacing: -1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6 }}>Settings</Text>
    <Host style={{ flex: 1 }} colorScheme={dark ? 'dark' : 'light'} seedColor="#1BAAFF">
      <Form modifiers={[scrollContentBackground('hidden'), background(page), listSectionSpacing('compact')]}>
        <Section>
          <Button onPress={() => go('Account & sign-in')} modifiers={[buttonStyle('plain'), ...rowModifiers, listRowSeparator('hidden')] }>
            <HStack spacing={13}>
              <Symbol systemName="person.fill" size={24} color="#FFFFFF" modifiers={[frame({ width: 50, height: 50 }), background('#1689E1'), cornerRadius(25)]} />
              <VStack alignment="leading" spacing={3}>
                <NativeText modifiers={[font({ textStyle: 'title3', weight: 'semibold' }), foregroundStyle(c.text)]}>Account</NativeText>
                {valueText('Free · Account & sign-in')}
              </VStack>
              <Spacer />
              <Symbol systemName="chevron.right" size={12} color={c.muted} />
            </HStack>
          </Button>
        </Section>
        <Section>
          {row('MotionPulp Pro', 'star.circle', '#1689E1', '$9.99/month')}
          {row('AI credits', 'cylinder', '#8956EA', 'Unavailable')}
          {row('Ad-free access', 'sun.max', '#EE801F', 'Free plan')}
        </Section>
        <Section header={section('On This iPhone')}>
          {row('On-device AI', 'cpu', '#1579E7', canAnalyze ? model.title : 'No model selected')}
          <Toggle isOn={canAnalyze && getPreference('autoAnalyzeClips', 'false') === 'true'}
            onIsOnChange={value => { if (canAnalyze) { setPreference('autoAnalyzeClips', String(value)); refresh(n => n + 1); } }}
            modifiers={[...rowModifiers, tint('#1BAAFF'), disabled(!canAnalyze)]}>
            <HStack spacing={11}>
              {icon('viewfinder', '#099779')}
              <NativeText modifiers={[font({ textStyle: 'body' }), foregroundStyle(c.text)]}>Auto-analyze clips</NativeText>
            </HStack>
          </Toggle>
          {row('Storage & cache', 'externaldrive', '#818695', storage < 1e9 ? `${Math.round(storage / 1e6)} MB` : `${(storage / 1e9).toFixed(2)} GB`)}
        </Section>
        <Section header={section('General')}>
          {row('Appearance', 'moon.circle', '#555DB4', mode[0].toUpperCase() + mode.slice(1))}
          {row('Export defaults', 'square.and.arrow.up', '#0D81FF', getPreference('quality', '1080p · 30 fps'))}
          {row('Accessibility', 'accessibility', '#2F75CD')}
          {row('Privacy', 'lock.fill', '#496CC1')}
          {row('Help & support', 'questionmark.circle', '#656B77')}
          {row('About', 'checkmark.seal', '#56616D')}
        </Section>
      </Form>
    </Host>
  </View>;
}
