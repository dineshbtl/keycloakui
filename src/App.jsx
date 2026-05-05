import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { ConfigProvider, theme as antdTheme, message, App as AntdApp } from 'antd';
import Sidebar from './components/Sidebar';
import UsersPage from './pages/UsersPage';
import AppsPage from './pages/AppsPage';
import Dashboard from './pages/Dashboard';
import RolesPage from './pages/RolesPage';
import GroupsPage from './pages/GroupsPage';
import AuditPage    from './pages/AuditPage';
import SettingsPage from './pages/SettingsPage';
import ManageAppsPage from './pages/ManageAppsPage';
import { syncToken, setRealmName } from './adminClient';

function App({ onLogout }) {
  const [theme, setTheme] = useState(localStorage.getItem('theme') || 'dark');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [currentRealm, setCurrentRealm] = useState(localStorage.getItem('activeRealm') || 'master');
  const [realms, setRealms] = useState([{ realm: currentRealm }]);

  useEffect(() => {
    document.body.className = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  // Ensure admin client is initialized with the persisted realm
  useEffect(() => {
    setRealmName(currentRealm);
  }, []);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleRealmChange = (newRealm) => {
    setCurrentRealm(newRealm);
    setRealmName(newRealm);
    localStorage.setItem('activeRealm', newRealm);
  };

  const fetchRealms = async () => {
    try {
      const kc = await syncToken();
      const allRealms = await kc.realms.find();
      setRealms(allRealms);
    } catch (err) {
      console.error("Failed to fetch realms:", err);
      // Fallback: we at least know 'master' exists
    }
  };

  useEffect(() => {
    fetchRealms();
  }, []);

  return (
    <ConfigProvider
      theme={{
        algorithm: theme === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: '#6366f1',
          borderRadius: 12,
          fontFamily: "'Inter', sans-serif",
        },
      }}
    >
      <AntdApp>
        <Router>
          <div className="app-container">
            {/* Mobile Header */}
            <div 
              className="mobile-header glass" 
              style={{ 
                display: 'none', position: 'fixed', top: 0, left: 0, right: 0, 
                height: '60px', padding: '0 20px', alignItems: 'center', 
                justifyContent: 'space-between', zIndex: 40, borderBottom: '1px solid var(--card-border)',
                borderRadius: 0
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--primary-color)' }}>IAM Control</div>
              <button className="btn btn-outline" style={{ padding: '8px' }} onClick={() => setIsSidebarOpen(true)}>
                <Menu size={20} />
              </button>
            </div>

            {/* Sidebar overlay backdrop for mobile */}
            {isSidebarOpen && (
              <div 
                style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 45 }}
                onClick={() => setIsSidebarOpen(false)}
              />
            )}

            <Sidebar 
              isOpen={isSidebarOpen} 
              setIsOpen={setIsSidebarOpen} 
              theme={theme} 
              toggleTheme={toggleTheme}
              currentRealm={currentRealm}
              realms={realms}
              onRealmChange={handleRealmChange}
              onLogout={onLogout}
            />
            
            <main className="main-content">
              <Routes>
                <Route path="/" element={<Navigate to="/dashboard" replace />} />
                <Route path="/dashboard" element={<Dashboard currentRealm={currentRealm} />} />
                <Route path="/users" element={<UsersPage currentRealm={currentRealm} />} />
                <Route path="/apps" element={<AppsPage currentRealm={currentRealm} />} />
                <Route path="/roles" element={<RolesPage currentRealm={currentRealm} />} />
                <Route path="/groups" element={<GroupsPage currentRealm={currentRealm} />} />
                <Route path="/audit" element={<AuditPage currentRealm={currentRealm} />} />
                <Route path="/settings" element={<SettingsPage currentRealm={currentRealm} />} />
                <Route path="/manage-apps" element={<ManageAppsPage currentRealm={currentRealm} />} />
              </Routes>
            </main>
          </div>
        </Router>
      </AntdApp>
    </ConfigProvider>
  );
}

export default App;
