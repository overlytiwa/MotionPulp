import { Redirect } from 'expo-router';
import { getPreference } from '@/state/theme';
export default function Start() { return <Redirect href={getPreference('welcomed') === 'yes' ? '/(tabs)' : '/welcome'} />; }
