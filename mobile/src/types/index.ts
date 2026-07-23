export type Role = 'resident' | 'guard' | 'admin';

export interface House {
  id: string;
  address: string;
  section?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  house?: House | null;
}

export type VisitStatus =
  | 'pending'
  | 'checked_in'
  | 'checked_out'
  | 'expired'
  | 'cancelled';

export interface Visit {
  id: string;
  visitorName: string;
  visitorPhone?: string;
  qrToken: string;
  type: 'single' | 'recurring';
  status: VisitStatus;
  validFrom: string;
  validUntil: string;
  createdAt: string;
}

export interface AccessLog {
  id: string;
  direction: 'in' | 'out';
  gateName?: string;
  timestamp: string;
  visit: Visit;
}
