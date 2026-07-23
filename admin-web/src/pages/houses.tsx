import { FormEvent, useEffect, useState } from 'react';
import Layout from '@/components/Layout';
import { housesApi, getErrorMessage, House } from '@/lib/api';

export default function HousesPage() {
  const [houses, setHouses] = useState<House[]>([]);
  const [address, setAddress] = useState('');
  const [section, setSection] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadHouses = () => housesApi.list().then(setHouses).catch(() => {});

  useEffect(() => {
    loadHouses();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!address.trim()) {
      setError('La dirección es obligatoria.');
      return;
    }
    setSubmitting(true);
    try {
      await housesApi.create({ address, section: section || undefined });
      setAddress('');
      setSection('');
      loadHouses();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Casas</h1>
          <p className="page-subtitle">Direcciones registradas en el fraccionamiento.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="form-panel">
        <div className="form-row">
          <input
            className="input"
            placeholder="Dirección (ej. Calle Roble 123)"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <input
            className="input"
            placeholder="Sección (opcional)"
            value={section}
            onChange={(e) => setSection(e.target.value)}
          />
          <button className="btn btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Agregando…' : 'Agregar'}
          </button>
        </div>
        {error && <p className="error-text">{error}</p>}
      </form>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Dirección</th>
              <th>Sección</th>
              <th>Residentes</th>
            </tr>
          </thead>
          <tbody>
            {houses.map((house) => (
              <tr key={house.id}>
                <td>{house.address}</td>
                <td>{house.section ?? '—'}</td>
                <td>{house.residents?.length ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {houses.length === 0 && <div className="table-empty">Aún no hay casas registradas.</div>}
      </div>
    </Layout>
  );
}
