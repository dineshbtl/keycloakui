import { useState, useEffect } from 'react';
import { Users, LayoutGrid, ShieldAlert, Activity, RefreshCw, Power } from 'lucide-react';
import { syncToken } from '../adminClient';

export default function Dashboard({ currentRealm }) {
  const [data, setData] = useState({ employees: 0, apps: 0, roles: 0, groups: 0 });
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sessionsLoading, setSessionsLoading] = useState(true);

  const isInternalClient = (clientId) => [
    'account', 'account-console', 'admin-cli', 'broker',
    'realm-management', 'security-admin-console', 'master-realm',
  ].includes(clientId)
    || clientId.endsWith('-realm')  // e.g. test-realm-realm
    || clientId.startsWith('__');

  const fetchLiveStats = async () => {
    try {
      setLoading(true);
      setSessionsLoading(true);
      const kc = await syncToken();
      
      const [users, allClients, roles, groups] = await Promise.all([
        kc.users.find(),
        kc.clients.find(),
        kc.roles.find(),
        kc.groups.find()
      ]);
      
      const customClients = allClients.filter(c => !isInternalClient(c.clientId));
      const customRoles = roles.filter(r => !r.name.startsWith('default-roles-'));

      setData({
        employees: users.length || 0,
        apps: customClients.length || 0,
        roles: customRoles.length || 0,
        groups: groups.length || 0
      });

      // Fetch all Realm sessions across all clients
      const sessionsMap = new Map();
      
      const clientsWithSessions = await Promise.allSettled(
        allClients.map(client => kc.clients.listSessions({ id: client.id }))
      );

      clientsWithSessions.forEach(result => {
        if (result.status === 'fulfilled' && Array.isArray(result.value)) {
          result.value.forEach(session => {
            if (!sessionsMap.has(session.id)) {
              sessionsMap.set(session.id, { ...session });
            } else {
              const existing = sessionsMap.get(session.id);
              existing.clients = { ...existing.clients, ...session.clients };
            }
          });
        }
      });

      const activeSessions = Array.from(sessionsMap.values()).sort((a, b) => b.start - a.start);
      setSessions(activeSessions);
    } catch (err) {
      console.error("Dashboard stats sync failed:", err);
    } finally {
      setLoading(false);
      setSessionsLoading(false);
    }
  };

  const handleKillSession = async (sessionId) => {
    if (!confirm("Are you sure you want to terminate this user's session? They will be instantly logged out.")) return;
    try {
      setSessionsLoading(true);
      const kc = await syncToken();
      await kc.realms.deleteSession({ realm: currentRealm, session: sessionId });
      // Refresh the table
      fetchLiveStats();
    } catch (err) {
      console.error("Failed to kill session:", err);
      alert("Failed to kill session: " + err.message);
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    fetchLiveStats();
  }, [currentRealm]);

  const stats = [
    { label: 'Total Employees', value: loading ? '...' : data.employees, icon: Users, color: 'var(--primary-color)' },
    { label: 'Active Apps', value: loading ? '...' : data.apps, icon: LayoutGrid, color: 'var(--success-color)' },
    { label: 'Total Roles', value: loading ? '...' : data.roles, icon: ShieldAlert, color: 'var(--warning-color)' },
    { label: 'Total Groups', value: loading ? '...' : data.groups, icon: Activity, color: 'var(--accent-color)' },
  ];

  return (
    <div className="animate-fade-in">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Live Overview of your Keycloak IAM environment</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button 
            className="btn btn-outline" 
            style={{ padding: '8px 16px', borderRadius: '20px', fontSize: '0.85rem' }}
            onClick={fetchLiveStats}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Refresh Data
          </button>
          <div style={{ padding: '8px 16px', background: 'rgba(255,255,255,0.05)', borderRadius: '20px', fontSize: '0.85rem', color: 'var(--success-color)', display: 'flex', alignItems: 'center', gap: '8px'}}>
            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--success-color)' }} className={loading ? '' : 'pulse'}></div>
            Live Sync Active
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '24px', marginBottom: '24px' }}>
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div key={i} className="glass" style={{ padding: '24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div style={{ background: `rgba(255,255,255,0.05)`, padding: '16px', borderRadius: '12px', color: stat.color }}>
                <Icon size={32} />
              </div>
              <div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '4px' }}>{stat.label}</p>
                <h3 style={{ fontSize: '1.8rem', fontWeight: '700' }}>{stat.value}</h3>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Sessions Table */}
      <div className="glass" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <h2 style={{ fontSize: '1.2rem', fontWeight: '600' }}>Active Realm Sessions</h2>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            {sessionsLoading ? 'Loading sessions...' : `${sessions.length} Active`}
          </div>
        </div>
        
        <div className="data-table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Type</th>
                <th>Started</th>
                <th>Last access</th>
                <th>IP address</th>
                <th>Clients</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sessionsLoading ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    Scanning all clients for sessions...
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan="6" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    No active sessions found.
                  </td>
                </tr>
              ) : (
                sessions.map(session => (
                  <tr key={session.id}>
                    <td style={{ fontWeight: 500, color: 'var(--primary-color)' }}>{session.username}</td>
                    <td style={{ fontSize: '0.85rem' }}>REGULAR</td>
                    <td style={{ fontSize: '0.85rem' }}>{new Date(session.start).toLocaleString()}</td>
                    <td style={{ fontSize: '0.85rem' }}>{new Date(session.lastAccess).toLocaleString()}</td>
                    <td style={{ fontSize: '0.85rem' }}>{session.ipAddress}</td>
                    <td style={{ fontSize: '0.85rem' }}>
                      {Object.values(session.clients || {}).join(', ')}
                    </td>
                    <td>
                      <button 
                        className="btn btn-outline" 
                        style={{ padding: '6px', color: 'var(--danger-color)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                        title="Kill Session"
                        onClick={() => handleKillSession(session.id)}
                        disabled={sessionsLoading}
                      >
                        <Power size={14} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
