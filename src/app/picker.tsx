import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useProjects } from '@/state/projects';
import { DevicePicker } from '@/ui/DevicePicker';
import { usePalette } from '@/ui/primitives';

export default function Picker() {
  const router = useRouter(), store = useProjects(), c = usePalette();
  const { bottom } = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: c.bg, paddingBottom: bottom }}>
    <DevicePicker newProject onClose={() => router.back()} onConfirm={(media, name) => {
      const project = store.create(name || 'Untitled Project', media);
      router.replace({ pathname: '/project/[id]', params: { id: project.id } });
    }} />
  </View>;
}
