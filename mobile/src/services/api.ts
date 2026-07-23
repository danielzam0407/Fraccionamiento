import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthUser, Visit, AccessLog } from '../types';

// Ajusta esta URL: usa la IP de tu máquina si pruebas en un dispositivo físico.
const BASE_URL = 'http://localhost:3000/api';

const TOKEN_KEY = 'fraccionamiento_token';

export const api = axios.create({ baseURL: BASE_URL });

api.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export async function login(email: string, password: string) {
  const { data } = await api.post<{ accessToken: string; user: AuthUser }>(
    '/auth/login',
    { email, password },
  );
  await AsyncStorage.setItem(TOKEN_KEY, data.accessToken);
  return data.user;
}

export async function logout() {
  await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function inviteVisitor(payload: {
  visitorName: string;
  visitorPhone?: string;
  type: 'single' | 'recurring';
  validFrom: string;
  validUntil: string;
}) {
  const { data } = await api.post<Visit>('/visits', payload);
  return data;
}

export async function getHouseAccessHistory(houseId: string) {
  const { data } = await api.get<AccessLog[]>(`/access-logs/house/${houseId}`);
  return data;
}

export async function scanCheckIn(qrToken: string, gateName?: string) {
  const { data } = await api.post<Visit>('/visits/check-in', {
    qrToken,
    gateName,
  });
  return data;
}

export async function scanCheckOut(qrToken: string, gateName?: string) {
  const { data } = await api.post<Visit>('/visits/check-out', {
    qrToken,
    gateName,
  });
  return data;
}
