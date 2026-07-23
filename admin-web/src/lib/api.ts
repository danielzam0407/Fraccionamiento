import axios from 'axios';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api';
const TOKEN_KEY = 'fraccionamiento_admin_token';

export const api = axios.create({ baseURL: BASE_URL });

export function getErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string | string[] } | undefined;
    if (data?.message) {
      return Array.isArray(data.message) ? data.message.join(', ') : data.message;
    }
  }
  return 'Ocurrió un error inesperado. Intenta de nuevo.';
}

api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem(TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  role: 'resident' | 'guard' | 'admin';
}

export async function login(email: string, password: string) {
  const { data } = await api.post<{ accessToken: string; user: AdminUser }>(
    '/auth/login',
    { email, password },
  );
  window.localStorage.setItem(TOKEN_KEY, data.accessToken);
  window.localStorage.setItem('fraccionamiento_admin_user', JSON.stringify(data.user));
  return data.user;
}

export function logout() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem('fraccionamiento_admin_user');
}

export function getStoredUser(): AdminUser | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem('fraccionamiento_admin_user');
  return raw ? JSON.parse(raw) : null;
}

export interface House {
  id: string;
  address: string;
  section?: string;
  residents?: { id: string; fullName: string }[];
}

export interface ResidentUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: 'resident' | 'guard' | 'admin';
  house?: House | null;
  isActive: boolean;
}

export const housesApi = {
  list: () => api.get<House[]>('/houses').then((r) => r.data),
  create: (payload: { address: string; section?: string }) =>
    api.post<House>('/houses', payload).then((r) => r.data),
};

export const usersApi = {
  list: () => api.get<ResidentUser[]>('/users').then((r) => r.data),
  create: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    role: 'resident' | 'guard' | 'admin';
    houseId?: string;
  }) => api.post<ResidentUser>('/users', payload).then((r) => r.data),
};

export type VisitStatus = 'pending' | 'checked_in' | 'checked_out' | 'expired' | 'cancelled';

export interface Visit {
  id: string;
  visitorName: string;
  visitorPhone?: string;
  type: 'single' | 'recurring';
  status: VisitStatus;
  validFrom: string;
  validUntil: string;
  createdAt: string;
  house: House;
  invitedBy: ResidentUser;
}

export const visitsApi = {
  byHouse: (houseId: string) => api.get<Visit[]>(`/visits/house/${houseId}`).then((r) => r.data),
};

export type AccessDirection = 'in' | 'out';

export interface AccessLog {
  id: string;
  direction: AccessDirection;
  gateName?: string;
  timestamp: string;
  visit: Visit;
  registeredBy: ResidentUser | null;
}

export const accessLogsApi = {
  recent: (limit = 50) => api.get<AccessLog[]>('/access-logs', { params: { limit } }).then((r) => r.data),
  byHouse: (houseId: string) => api.get<AccessLog[]>(`/access-logs/house/${houseId}`).then((r) => r.data),
};
