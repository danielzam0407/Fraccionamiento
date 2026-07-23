import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, Alert, Button } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useCodeScanner,
} from 'react-native-vision-camera';
import { scanCheckIn, scanCheckOut } from '../../services/api';

const GATE_NAME = 'Caseta principal';

export default function ScannerScreen() {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!hasPermission) {
      requestPermission();
    }
  }, [hasPermission, requestPermission]);

  const handleCode = useCallback(
    async (qrToken: string) => {
      if (processing) return;
      setProcessing(true);
      try {
        const visit =
          mode === 'in'
            ? await scanCheckIn(qrToken, GATE_NAME)
            : await scanCheckOut(qrToken, GATE_NAME);
        Alert.alert(
          mode === 'in' ? 'Entrada registrada' : 'Salida registrada',
          visit.visitorName,
        );
      } catch (error: any) {
        Alert.alert('No se pudo registrar', error?.response?.data?.message ?? 'Código inválido o vencido');
      } finally {
        // pequeña pausa para evitar doble lectura del mismo código
        setTimeout(() => setProcessing(false), 1500);
      }
    },
    [mode, processing],
  );

  const codeScanner = useCodeScanner({
    codeTypes: ['qr'],
    onCodeScanned: (codes) => {
      const value = codes[0]?.value;
      if (value) {
        handleCode(value);
      }
    },
  });

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text>Se necesita acceso a la cámara para escanear códigos QR.</Text>
      </View>
    );
  }

  if (!device) {
    return (
      <View style={styles.center}>
        <Text>No se encontró una cámara disponible.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive
        codeScanner={codeScanner}
      />
      <View style={styles.overlay}>
        <Text style={styles.modeLabel}>Modo: {mode === 'in' ? 'Entrada' : 'Salida'}</Text>
        <Button
          title={`Cambiar a ${mode === 'in' ? 'Salida' : 'Entrada'}`}
          onPress={() => setMode((m) => (m === 'in' ? 'out' : 'in'))}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  overlay: {
    position: 'absolute',
    bottom: 32,
    left: 0,
    right: 0,
    alignItems: 'center',
    gap: 8,
  },
  modeLabel: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
});
