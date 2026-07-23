import { FormEvent, useEffect, useState } from 'react';
import Layout from '@/components/Layout';
import { usersApi, getErrorMessage, ResidentUser } from '@/lib/api';

export default function GuardsPage() {
  const [guards, setGuards] = useState<ResidentUser[]>([]);
  const [form, setForm] = useState({ fullName: '', email: '', password: '', phone: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    usersApi.list().then((all) => setGuards(all.filter((u) => u.role === 'guard')));
  };

  useEffect(load, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.fullName || !form.email) {
      setError('Completa nombre y correo.');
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
        role: 'guard',
      });
      setForm({ fullName: '', email: '', password: '', phone: '' });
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
          <h1 className="page-title">Guardias</h1>
          <p className="page-subtitle">Personal de seguridad con acceso al escáner de QR.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="form-panel">
        <div className="form-row">
          <input className="input" placeholder="Nombre completo" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          <input className="input" type="email" placeholder="Correo" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="input" placeholder="Contraseña temporal (mín. 8 caracteres)" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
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
            </tr>
          </thead>
          <tbody>
            {guards.map((g) => (
              <tr key={g.id}>
                <td>{g.fullName}</td>
                <td>{g.email}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {guards.length === 0 && <div className="table-empty">Aún no hay guardias registrados.</div>}
      </div>
    </Layout>
  );
}
