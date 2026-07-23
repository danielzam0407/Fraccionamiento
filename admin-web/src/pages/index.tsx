import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import Layout from '@/components/Layout';
import { getStoredUser, housesApi, usersApi, House, ResidentUser } from '@/lib/api';

export default function DashboardPage() {
  const router = useRouter();
  const [houses, setHouses] = useState<House[]>([]);
  const [users, setUsers] = useState<ResidentUser[]>([]);

  useEffect(() => {
    if (!getStoredUser()) {
      router.push('/login');
      return;
    }
    housesApi.list().then(setHouses).catch(() => {});
    usersApi.list().then(setUsers).catch(() => {});
  }, [router]);

  const residentsCount = users.filter((u) => u.role === 'resident').length;
  const guardsCount = users.filter((u) => u.role === 'guard').length;

  return (
    <Layout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Resumen general del fraccionamiento.</p>
        </div>
      </div>
      <div className="stat-grid">
        <StatCard label="Casas" value={houses.length} />
        <StatCard label="Residentes" value={residentsCount} />
        <StatCard label="Guardias" value={guardsCount} />
      </div>
    </Layout>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="stat-card">
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
