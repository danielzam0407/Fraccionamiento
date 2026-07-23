import React from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ResidentStackParamList } from '../../navigation/RootNavigator';

type Props = NativeStackScreenProps<ResidentStackParamList, 'Home'>;

export default function HomeScreen({ navigation }: Props) {
  const { user, signOut } = useAuth();

  return (
    <View style={styles.container}>
      <Text style={styles.greeting}>Hola, {user?.fullName}</Text>
      <Text style={styles.house}>{user?.house?.address}</Text>

      <View style={styles.actions}>
        <Button
          title="Invitar visitante"
          onPress={() => navigation.navigate('InviteVisitor')}
        />
        <View style={styles.spacer} />
        <Button
          title="Historial de accesos"
          onPress={() => navigation.navigate('AccessHistory')}
        />
        <View style={styles.spacer} />
        <Button title="Cerrar sesión" color="#c0392b" onPress={signOut} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, paddingTop: 64 },
  greeting: { fontSize: 24, fontWeight: '600' },
  house: { fontSize: 16, color: '#666', marginBottom: 32 },
  actions: { gap: 12 },
  spacer: { height: 12 },
});
