import { useState, useEffect } from 'react';
import { Activity, ShieldAlert, Clock, Info, Download, User } from 'lucide-react';
import Papa from 'papaparse';
import { syncToken } from '../adminClient';

export default function AuditPage({ currentRealm }) {
  const [view, setView]       = useState('user'); // 'user' | 'admin'
  const [events, setEvents]   = useState([]);
  const [loading, setLoading] = useState(true);

  // userId → { email, username, firstName, lastName }
  const [userMap, setUserMap] = useState({});

  useEffect(() => {
    const fetchAudits = async () => {
      try {
        setLoading(true);
        const kc = await syncToken();

        if (view === 'user') {
          const res = await kc.realms.findEvents({ realm: currentRealm, max: 50 });
          setEvents(res);

          // Resolve any userId that doesn't already have email in event details
          const idsToResolve = [
            ...new Set(
              res
                .filter(ev => ev.userId && !ev.details?.email && !ev.details?.username)
                .map(ev => ev.userId)
            )
          ];

          if (idsToResolve.length > 0) {
            const resolved = {};
            await Promise.allSettled(
              idsToResolve.map(async (uid) => {
                try {
                  const user = await kc.users.findOne({ id: uid });
                  if (user) {
                    resolved[uid] = {
                      email:     user.email     || '',
                      username:  user.username  || '',
                      firstName: user.firstName || '',
                      lastName:  user.lastName  || '',
                    };
                  }
                } catch {
                  // user may have been deleted — leave as ID
                }
              })
            );
            setUserMap(prev => ({ ...prev, ...resolved }));
          }
        } else {
          const res = await kc.realms.findAdminEvents({ realm: currentRealm, max: 50 });
          setEvents(res);

          // Resolve admin IDs too
          const adminIds = [
            ...new Set(
              res
                .filter(ev => ev.authDetails?.userId)
                .map(ev => ev.authDetails.userId)
            )
          ];
          if (adminIds.length > 0) {
            const resolved = {};
            await Promise.allSettled(
              adminIds.map(async (uid) => {
                try {
                  const user = await kc.users.findOne({ id: uid });
                  if (user) {
                    resolved[uid] = {
                      email:    user.email    || '',
                      username: user.username || '',
                    };
                  }
                } catch { /* deleted user */ }
              })
            );
            setUserMap(prev => ({ ...prev, ...resolved }));
          }
        }
      } catch (err) {
        console.error('Failed to fetch audit events:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchAudits();
  }, [view, currentRealm]);

  /** Returns a human-readable identity string for an event */
  const resolveUser = (ev) => {
    // First priority: email/username embedded in event details
    if (ev.details?.email)    return ev.details.email;
    if (ev.details?.username) return ev.details.username;
    // Second priority: looked-up user from userMap
    if (ev.userId && userMap[ev.userId]) {
      const u = userMap[ev.userId];
      const name = [u.firstName, u.lastName].filter(Boolean).join(' ');
      return u.email || name || u.username || ev.userId;
    }
    // Fallback: raw UUID (shortened for readability)
    if (ev.userId) return `${ev.userId.substring(0, 8)}…`;
    return 'System';
  };

  const resolveAdmin = (ev) => {
    const uid = ev.authDetails?.userId;
    if (!uid) return 'System';
    if (userMap[uid]) {
      const u = userMap[uid];
      return u.email || u.username || `${uid.substring(0, 8)}…`;
    }
    return `${uid.substring(0, 8)}…`;
  };

  const handleExportCSV = () => {
    if (events.length === 0) return;
    const flattenedData = view === 'user'
      ? events.map(ev => ({
          Time:    new Date(ev.time).toLocaleString(),
          Type:    ev.type || 'UNKNOWN',
          Client:  ev.clientId || 'N/A',
          User:    resolveUser(ev),
          IP:      ev.ipAddress || 'Unknown',
        }))
      : events.map(ev => ({
          Time:       new Date(ev.time).toLocaleString(),
          Operation:  ev.operationType || 'UNKNOWN',
          Resource:   ev.resourceType  || 'N/A',
          TargetPath: ev.resourcePath  || '',
          Admin:      resolveAdmin(ev),
          AdminIP:    ev.authDetails?.ipAddress || '-',
        }));

    const csv  = Papa.unparse(flattenedData);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href  = url;
    link.download = `SecurityAudit_${view === 'user' ? 'UserEvents' : 'AdminActions'}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Security &amp; Audit Logs</h1>
        <p className="page-subtitle">Real-time tracking of sensitive environment actions</p>
      </div>

      <div className="audit-toolbar" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '24px', gap: '12px' }}>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button className={`btn ${view === 'user' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setView('user')}>
            <Activity size={16} /> User Events
          </button>
          <button className={`btn ${view === 'admin' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setView('admin')}>
            <ShieldAlert size={16} /> Admin Actions
          </button>
        </div>
        <button
          className="btn btn-outline"
          onClick={handleExportCSV}
          disabled={loading || events.length === 0}
          style={{ flexShrink: 0 }}
        >
          <Download size={16} /> Export CSV
        </button>
      </div>

      <div className="glass" style={{ padding: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-secondary)', marginBottom: '20px', fontSize: '0.85rem', flexWrap: 'wrap' }}>
          <Info size={15} style={{ flexShrink: 0 }} />
          Showing 50 most recent {view === 'user' ? 'user events' : 'admin actions'}
          {loading && <span style={{ marginLeft: '8px', color: 'var(--primary-color)' }}>· resolving identities…</span>}
        </div>

        <div className="data-table-container">
          <table className="data-table">
            <thead>
              {view === 'user' ? (
                <tr>
                  <th>Time</th>
                  <th>Event Type</th>
                  <th>Client</th>
                  <th>User / Email</th>
                  <th>IP Address</th>
                </tr>
              ) : (
                <tr>
                  <th>Time</th>
                  <th>Operation</th>
                  <th>Resource</th>
                  <th>Target Path</th>
                  <th>Admin</th>
                </tr>
              )}
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    Scanning security logs…
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', padding: '32px', color: 'var(--text-secondary)' }}>
                    No audit records found in Keycloak.
                  </td>
                </tr>
              ) : view === 'user' ? (
                events.map((ev, i) => (
                  <tr key={ev.id || i}>
                    <td style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Clock size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                        {new Date(ev.time).toLocaleString()}
                      </div>
                    </td>
                    <td style={{ fontWeight: 600, color: ev.type?.includes('ERROR') ? 'var(--danger-color)' : 'var(--success-color)', whiteSpace: 'nowrap' }}>
                      {ev.type}
                    </td>
                    <td><span className="badge neutral">{ev.clientId || '—'}</span></td>
                    <td style={{ fontSize: '0.85rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <User size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                        {resolveUser(ev)}
                      </div>
                    </td>
                    <td style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {ev.ipAddress}
                    </td>
                  </tr>
                ))
              ) : (
                events.map((ev, i) => (
                  <tr key={ev.id || i}>
                    <td style={{ fontSize: '0.85rem', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Clock size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                        {new Date(ev.time).toLocaleString()}
                      </div>
                    </td>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{ev.operationType}</td>
                    <td><span className="badge neutral">{ev.resourceType || '—'}</span></td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {ev.resourcePath}
                    </td>
                    <td style={{ fontSize: '0.85rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <User size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
                        <div>
                          {resolveAdmin(ev)}
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                            {ev.authDetails?.ipAddress}
                          </div>
                        </div>
                      </div>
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
