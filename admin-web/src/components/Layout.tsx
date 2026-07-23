import Link from 'next/link';
import { useRouter } from 'next/router';
import { PropsWithChildren } from 'react';
import { logout } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard' },
  { href: '/houses', label: 'Casas' },
  { href: '/residents', label: 'Residentes' },
  { href: '/guards', label: 'Guardias' },
  { href: '/visits', label: 'Visitas' },
  { href: '/access-logs', label: 'Accesos' },
];

export default function Layout({ children }: PropsWithChildren) {
  const router = useRouter();

  const handleLogout = () => {
    logout();
    router.push('/login');
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="sidebar-brand-mark">F</span>
          Fraccionamiento
        </div>
        <nav className="nav">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${router.pathname === item.href ? ' active' : ''}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <button className="nav-logout" onClick={handleLogout}>
          Cerrar sesión
        </button>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
