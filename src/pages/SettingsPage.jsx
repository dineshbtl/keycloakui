import { useState, useEffect } from 'react';
import { Settings, LayoutGrid, Save, Info, CheckCircle, RefreshCw, Shield } from 'lucide-react';
import { syncToken } from '../adminClient';
import { message, Switch, Select } from 'antd';

// ── Shared helpers (same filter as AppsPage / Dashboard) ─────────────────────
const isInternalClient = (clientId) =>
  ['account', 'account-console', 'admin-cli', 'broker',
   'realm-management', 'security-admin-console', 'master-realm'].includes(clientId)
  || clientId.endsWith('-realm')
  || clientId.startsWith('__');

// ── Storage keys & exported getters ──────────────────────────────────────────
export const STORAGE_KEY      = 'iam_default_app_access';
export const ROLE_STORAGE_KEY = 'iam_default_role';

/** Returns the saved default clientIds array (or []) */
export const getDefaultAppAccess = () => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); }
  catch { return []; }
};

/** Returns the saved default role name (or null) */
export const getDefaultRole = () =>
  localStorage.getItem(ROLE_STORAGE_KEY) || null;

// ─────────────────────────────────────────────────────────────────────────────

export default function SettingsPage({ currentRealm }) {
  // App access state
  const [clients, setClients]   = useState([]);
  const [selected, setSelected] = useState(new Set());

  // Role state
  const [roles, setRoles]             = useState([]);
  const [defaultRole, setDefaultRole] = useState(null); // role name string

  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [saved, setSaved]     = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const kc  = await syncToken();
        const [allClients, allRoles] = await Promise.all([
          kc.clients.find(),
          kc.roles.find(),
        ]);

        const custom = allClients
          .filter(c => !isInternalClient(c.clientId))
          .map(c => ({ id: c.id, clientId: c.clientId, description: c.description || '' }));
        setClients(custom);

        const customRoles = allRoles.filter(r => !r.name.startsWith('default-roles-'));
        setRoles(customRoles);

        // Restore saved selections
        setSelected(new Set(getDefaultAppAccess()));
        setDefaultRole(getDefaultRole());
      } catch (err) {
        console.error('Failed to load settings:', err);
        message.error('Failed to load settings');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [currentRealm]);

  const toggle = (clientId) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(clientId) ? next.delete(clientId) : next.add(clientId);
      return next;
    });
    setSaved(false);
  };

  const handleSave = () => {
    setSaving(true);
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...selected]));
    if (defaultRole) {
      localStorage.setItem(ROLE_STORAGE_KEY, defaultRole);
    } else {
      localStorage.removeItem(ROLE_STORAGE_KEY);
    }
    setTimeout(() => {
      setSaving(false);
      setSaved(true);
      message.success('Settings saved');
    }, 400);
  };

  const sectionIcon = (icon, color = 'var(--primary-color)') => (
    <div style={{
      width: '44px', height: '44px', borderRadius: '12px', flexShrink: 0,
      background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.2)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
    }}>
      {icon}
    </div>
  );

  return (
    <div className="animate-fade-in">
      {/* Header */}
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Configure IAM dashboard behaviour and defaults</p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '720px' }}>

        {/* ── Section 1: Default Role ── */}
        <div className="glass" style={{ padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '24px' }}>
            {sectionIcon(<Shield size={20} color="var(--primary-color)" />)}
            <div>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Default Role on User Creation
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                When an employee is created (single or bulk CSV) <strong>without a role specified</strong>,
                this realm role will be assigned automatically. Leave empty to assign no role by default.
              </p>
            </div>
          </div>

          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-secondary)' }}>
              <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} /> Loading roles…
            </div>
          ) : (
            <Select
              placeholder="— No default role —"
              allowClear
              value={defaultRole}
              onChange={val => { setDefaultRole(val || null); setSaved(false); }}
              style={{ width: '100%', maxWidth: '380px' }}
              size="large"
              options={roles.map(r => ({ label: r.name, value: r.name }))}
            />
          )}

          {defaultRole && (
            <div style={{ marginTop: '12px', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle size={13} color="var(--success-color)" />
              New employees without a role will be assigned: <strong style={{ color: 'var(--primary-color)' }}>{defaultRole}</strong>
            </div>
          )}
        </div>

        {/* ── Section 2: Default App Access ── */}
        <div className="glass" style={{ padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px', marginBottom: '28px' }}>
            {sectionIcon(<LayoutGrid size={20} color="var(--primary-color)" />)}
            <div>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Default App Access on User Creation
              </h2>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
                When a new employee is created, they will automatically be granted the{' '}
                <code style={{ fontSize: '0.8rem', color: 'var(--primary-color)' }}>employee</code> role
                on the applications selected below. If nothing is selected, no app access is granted automatically.
              </p>
            </div>
          </div>

          <div style={{
            display: 'flex', gap: '10px', padding: '12px 16px', marginBottom: '24px',
            background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.18)',
            borderRadius: '10px', fontSize: '0.82rem', color: 'var(--text-secondary)',
          }}>
            <Info size={14} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--primary-color)' }} />
            <span>
              App access can always be adjusted per-user via the <strong>App Access Matrix</strong> page.
            </span>
          </div>

          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--text-secondary)', padding: '16px 0' }}>
              <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} /> Loading applications…
            </div>
          ) : clients.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', padding: '16px 0' }}>
              No custom applications found in realm <strong>{currentRealm}</strong>.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
              {clients.map(client => {
                const isOn = selected.has(client.clientId);
                return (
                  <div
                    key={client.id}
                    onClick={() => toggle(client.clientId)}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '16px 20px', borderRadius: '12px', cursor: 'pointer',
                      border: `1px solid ${isOn ? 'rgba(99,102,241,0.35)' : 'var(--card-border)'}`,
                      background: isOn ? 'rgba(99,102,241,0.07)' : 'rgba(255,255,255,0.02)',
                      transition: 'all 0.2s',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      <div style={{
                        width: '36px', height: '36px', borderRadius: '9px', flexShrink: 0,
                        background: isOn ? 'rgba(99,102,241,0.15)' : 'rgba(255,255,255,0.05)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        transition: 'all 0.2s',
                      }}>
                        <LayoutGrid size={16} color={isOn ? 'var(--primary-color)' : 'var(--text-secondary)'} />
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                          {client.clientId}
                        </div>
                        {client.description && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {client.description}
                          </div>
                        )}
                      </div>
                    </div>
                    <Switch
                      checked={isOn}
                      onChange={() => toggle(client.clientId)}
                      onClick={(_, e) => e.stopPropagation()}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {!loading && (
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {selected.size === 0
                ? <><Info size={13} /> No apps selected — new users get no automatic app access.</>
                : <><CheckCircle size={13} color="var(--success-color)" />
                    <span>
                      New employees will auto-receive <strong style={{ color: 'var(--primary-color)' }}>{selected.size}</strong> app{selected.size > 1 ? 's' : ''}:&nbsp;
                      {[...selected].join(', ')}
                    </span>
                  </>
              }
            </div>
          )}
        </div>

        {/* ── Shared Save button ── */}
        <div>
          <button
            className="btn btn-primary"
            onClick={handleSave}
            disabled={saving || loading}
            style={{ minWidth: '160px' }}
          >
            {saving
              ? <><RefreshCw size={15} style={{ animation: 'spin 0.8s linear infinite' }} /> Saving…</>
              : saved
                ? <><CheckCircle size={15} /> Saved</>
                : <><Save size={15} /> Save Settings</>
            }
          </button>
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
