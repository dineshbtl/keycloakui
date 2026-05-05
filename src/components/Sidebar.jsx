import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, LayoutGrid, Shield, Sun, Moon, LogOut, Activity, Globe, Settings } from 'lucide-react';
import { Select, Space, Typography } from 'antd';
import keycloak from '../keycloak';

const { Text } = Typography;

export default function Sidebar({ isOpen, setIsOpen, theme, toggleTheme, currentRealm, realms, onRealmChange, onLogout }) {
  const location = useLocation();

  const links = [
    { name: 'Dashboard',   to: '/dashboard',   icon: LayoutDashboard },
    { name: 'Users',       to: '/users',       icon: Users },
    { name: 'App Access',  to: '/apps',        icon: LayoutGrid },
    { name: 'Manage Apps', to: '/manage-apps', icon: Settings },
    { name: 'Roles',       to: '/roles',       icon: Shield },
    { name: 'Groups',      to: '/groups',      icon: Users },
    { name: 'Audit Logs',  to: '/audit',       icon: Activity },
    { name: 'Settings',    to: '/settings',    icon: Settings },
  ];

  return (
    <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
      <div className="sidebar-logo">
        <Shield size={28} />
        <span>IAM Control</span>
      </div>

      <div style={{ padding: '0 24px 20px 24px' }}>
        <div style={{ background: 'rgba(99, 102, 241, 0.05)', padding: '12px', borderRadius: '12px', border: '1px solid var(--card-border)' }}>
          <Space orientation="vertical" size={4} style={{ width: '100%' }}>
            <Text type="secondary" style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 700 }}>Active Realm</Text>
            <Select
              value={currentRealm}
              onChange={onRealmChange}
              style={{ width: '100%' }}
              variant="borderless"
              suffixIcon={<Globe size={14} />}
              options={realms.map(r => ({ label: r.realm, value: r.realm }))}
              styles={{ popup: { root: { borderRadius: '12px' } } }}
            />
          </Space>
        </div>
      </div>
      
      <nav className="nav-links" style={{ flex: 1 }}>
        {links.map((link) => {
          const Icon = link.icon;
          const isActive = location.pathname === link.to;
          return (
            <Link
              key={link.name}
              to={link.to}
              className={`nav-link ${isActive ? 'active' : ''}`}
              onClick={() => setIsOpen(false)}
            >
              <Icon size={20} />
              {link.name}
            </Link>
          );
        })}
      </nav>

      <div style={{ padding: '24px', borderTop: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <button 
          className="btn btn-outline" 
          style={{ width: '100%', justifyContent: 'center' }}
          onClick={toggleTheme}
        >
          {theme === 'dark' ? (
            <><Sun size={18} /> Light Mode</>
          ) : (
            <><Moon size={18} /> Dark Mode</>
          )}
        </button>
        <button 
          className="btn btn-outline" 
          style={{ width: '100%', justifyContent: 'center', color: 'var(--danger-color)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
          onClick={onLogout || (() => keycloak.logout({ redirectUri: window.location.origin }))}
        >
          <LogOut size={18} /> Sign Out
        </button>
      </div>
    </aside>
  );
}
