import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { getHouseAccessHistory } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import type { AccessLog } from '../../types';

export default function AccessHistoryScreen() {
  const { user } = useAuth();
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user?.house?.id) {
      setLoading(false);
      return;
    }
    getHouseAccessHistory(user.house.id)
      .then(setLogs)
      .finally(() => setLoading(false));
  }, [user?.house?.id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <FlatList
      contentContainerStyle={styles.list}
      data={logs}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={<Text style={styles.empty}>Aún no hay accesos registrados</Text>}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Text style={styles.name}>
            {item.visit.visitorName} — {item.direction === 'in' ? 'Entrada' : 'Salida'}
          </Text>
          <Text style={styles.timestamp}>{new Date(item.timestamp).toLocaleString()}</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: 16 },
  empty: { textAlign: 'center', color: '#666', marginTop: 32 },
  row: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#eee' },
  name: { fontSize: 16, fontWeight: '500' },
  timestamp: { color: '#666', marginTop: 4 },
});
