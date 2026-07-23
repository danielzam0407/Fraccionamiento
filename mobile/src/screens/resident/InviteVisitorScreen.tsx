import React, { useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert, ScrollView } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { inviteVisitor } from '../../services/api';
import type { Visit } from '../../types';

export default function InviteVisitorScreen() {
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [visit, setVisit] = useState<Visit | null>(null);
  const [loading, setLoading] = useState(false);

  const handleInvite = async () => {
    if (!visitorName.trim()) {
      Alert.alert('Falta información', 'Escribe el nombre del visitante');
      return;
    }
    setLoading(true);
    try {
      const now = new Date();
      const validUntil = new Date(now.getTime() + 4 * 60 * 60 * 1000); // vigencia: 4 horas
      const created = await inviteVisitor({
        visitorName,
        visitorPhone: visitorPhone || undefined,
        type: 'single',
        validFrom: now.toISOString(),
        validUntil: validUntil.toISOString(),
      });
      setVisit(created);
    } catch (error) {
      Alert.alert('Error', 'No se pudo crear la invitación');
    } finally {
      setLoading(false);
    }
  };

  if (visit) {
    return (
      <View style={styles.qrContainer}>
        <Text style={styles.qrTitle}>Comparte este código con {visit.visitorName}</Text>
        <QRCode value={visit.qrToken} size={220} />
        <Text style={styles.qrHint}>Válido hasta {new Date(visit.validUntil).toLocaleString()}</Text>
        <Button title="Invitar a otra persona" onPress={() => setVisit(null)} />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Invitar visitante</Text>
      <TextInput
        style={styles.input}
        placeholder="Nombre del visitante"
        value={visitorName}
        onChangeText={setVisitorName}
      />
      <TextInput
        style={styles.input}
        placeholder="Teléfono (opcional)"
        keyboardType="phone-pad"
        value={visitorPhone}
        onChangeText={setVisitorPhone}
      />
      <Button
        title={loading ? 'Generando…' : 'Generar QR'}
        onPress={handleInvite}
        disabled={loading}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24 },
  title: { fontSize: 22, fontWeight: '600', marginBottom: 24 },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  qrContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  qrTitle: { fontSize: 18, fontWeight: '600', textAlign: 'center' },
  qrHint: { color: '#666', marginBottom: 16 },
});
