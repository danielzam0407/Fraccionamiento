import { useEffect, useState } from 'react';
import Layout from '@/components/Layout';
import { housesApi, visitsApi, House, Visit, VisitStatus } from '@/lib/api';

const STATUS_LABEL: Record<VisitStatus, string> = {
  pending: 'Pendiente',
  checked_in: 'Adentro',
  checked_out: 'Salió',
  expired: 'Expirada',
  cancelled: 'Cancelada',
};

const STATUS_BADGE: Record<VisitStatus, string> = {
  pending: 'badge-warning',
  checked_in: 'badge-success',
  checked_out: 'badge-muted',
  expired: 'badge-danger',
  cancelled: 'badge-danger',
};

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' });
}

export default function VisitsPage() {
  const [houses, setHouses] = useState<House[]>([]);
  const [houseId, setHouseId] = useState('');
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    housesApi.list().then((list) => {
      setHouses(list);
      if (list.length > 0) setHouseId(list[0].id);
    });
  }, []);

  useEffect(() => {
    if (!houseId) {
      setVisits([]);
      return;
    }
    setLoading(true);
    visitsApi
      .byHouse(houseId)
      .then(setVisits)
      .finally(() => setLoading(false));
  }, [houseId]);

  return (
    <Layout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Visitas</h1>
          <p className="page-subtitle">Invitaciones de visitantes generadas por cada casa (QR de un solo uso).</p>
        </div>
      </div>

      <div className="form-panel">
        <div className="form-row">
          <select className="select" value={houseId} onChange={(e) => setHouseId(e.target.value)} style={{ flex: 'none', minWidth: 240 }}>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>{h.address}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Visitante</th>
              <th>Invitado por</th>
              <th>Tipo</th>
              <th>Vigencia</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id}>
                <td>{v.visitorName}{v.visitorPhone ? ` · ${v.visitorPhone}` : ''}</td>
                <td>{v.invitedBy?.fullName ?? '—'}</td>
                <td>{v.type === 'single' ? 'Única' : 'Recurrente'}</td>
                <td>{formatDateTime(v.validFrom)} – {formatDateTime(v.validUntil)}</td>
                <td><span className={`badge ${STATUS_BADGE[v.status]}`}>{STATUS_LABEL[v.status]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && visits.length === 0 && (
          <div className="table-empty">
            {houses.length === 0 ? 'Primero registra una casa.' : 'Esta casa no tiene invitaciones registradas.'}
          </div>
        )}
      </div>
    </Layout>
  );
}
