import React from 'react';
import { Image, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { setPreference } from '@/state/theme';
import { Action, usePalette } from '@/ui/primitives';
export default function Welcome() { const c = usePalette(), router = useRouter(); return <View style={{ flex: 1, backgroundColor: c.bg, padding: 25, justifyContent: 'space-between' }}><View><Image source={require('../../assets/images/icon.png')} style={{ height: 100, width: 100, marginTop: 50 }} /><Text style={{ fontSize: 36, fontWeight: '700', color: c.text, marginTop: 28 }}>Edit in your own words</Text><Text style={{ color: c.muted, fontSize: 18, lineHeight: 26, marginTop: 12 }}>Shape a cut, add captions and fine tune each moment by hand.</Text></View><Action label="Get started" primary onPress={() => { setPreference('welcomed', 'yes'); router.replace('/(tabs)'); }} /></View>; }
