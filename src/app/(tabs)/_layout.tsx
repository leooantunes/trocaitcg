import { Tabs } from 'expo-router/js-tabs';
import { Easing } from 'react-native';
import { DURATION } from '../../lib/motion';
import { TabBar } from '../../components/TabBar';
import { colors } from '../../theme';

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        animation: 'shift',
        transitionSpec: {
          animation: 'timing',
          config: { duration: DURATION.tab, easing: Easing.inOut(Easing.ease) },
        },
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="lista" />
      <Tabs.Screen name="mensagens" />
      <Tabs.Screen name="perfil" />
    </Tabs>
  );
}
