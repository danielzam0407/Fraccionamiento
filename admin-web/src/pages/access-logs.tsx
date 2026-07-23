import { useEffect, useState } from 'react';
import Layout from '@/components/Layout';
import { accessLogsApi, AccessLog } from '@/lib/api';

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'medium' });
}

export default function AccessLogsPage() {
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    accessLogsApi
      .recent(100)
      .then(setLogs)
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <Layout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Bitácora de accesos</h1>
          <p className="page-subtitle">Entradas y salidas registradas por los guardias al escanear el QR.</p>
        </div>
        <button className="btn btn-primary" onClick={load}>
          Actualizar
        </button>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Movimiento</th>
              <th>Visitante</th>
              <th>Casa</th>
              <th>Caseta</th>
              <th>Guardia</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td>{formatDateTime(log.timestamp)}</td>
                <td>
                  <span className={`badge ${log.direction === 'in' ? 'badge-success' : 'badge-muted'}`}>
                    {log.direction === 'in' ? 'Entrada' : 'Salida'}
                  </span>
                </td>
                <td>{log.visit?.visitorName ?? '—'}</td>
                <td>{log.visit?.house?.address ?? '—'}</td>
                <td>{log.gateName ?? '—'}</td>
                <td>{log.registeredBy?.fullName ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && logs.length === 0 && (
          <div className="table-empty">Aún no hay movimientos de entrada o salida registrados.</div>
        )}
      </div>
    </Layout>
  );
}
