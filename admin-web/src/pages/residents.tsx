import { FormEvent, useEffect, useState } from 'react';
import Layout from '@/components/Layout';
import { usersApi, housesApi, getErrorMessage, ResidentUser, House } from '@/lib/api';

export default function ResidentsPage() {
  const [residents, setResidents] = useState<ResidentUser[]>([]);
  const [houses, setHouses] = useState<House[]>([]);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
    houseId: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    usersApi.list().then((all) => setResidents(all.filter((u) => u.role === 'resident')));
    housesApi.list().then(setHouses);
  };

  useEffect(load, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.fullName || !form.email || !form.houseId) {
      setError('Completa nombre, correo y casa.');
      return;
    }
    if (form.password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      await usersApi.create({
        email: form.email,
        password: form.password,
        fullName: form.fullName,
        phone: form.phone || undefined,
        role: 'resident',
        houseId: form.houseId,
      });
      setForm({ fullName: '', email: '', password: '', phone: '', houseId: '' });
      load();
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
          <h1 className="page-title">Residentes</h1>
          <p className="page-subtitle">Personas con acceso a la app como residentes.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="form-panel">
        <div className="form-row">
          <input className="input" placeholder="Nombre completo" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          <input className="input" type="email" placeholder="Correo" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="input" placeholder="Contraseña temporal (mín. 8 caracteres)" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <select className="select" value={form.houseId} onChange={(e) => setForm({ ...form, houseId: e.target.value })}>
            <option value="">Casa…</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>{h.address}</option>
            ))}
          </select>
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
              <th>Nombre</th>
              <th>Correo</th>
              <th>Casa</th>
            </tr>
          </thead>
          <tbody>
            {residents.map((r) => (
              <tr key={r.id}>
                <td>{r.fullName}</td>
                <td>{r.email}</td>
                <td>{r.house?.address ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {residents.length === 0 && <div className="table-empty">Aún no hay residentes registrados.</div>}
      </div>
    </Layout>
  );
}
