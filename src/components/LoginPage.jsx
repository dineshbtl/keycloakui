import { useState } from 'react';
import { ShieldCheck, Lock, Eye, EyeOff, AlertCircle, Users, LayoutGrid, Activity, Key } from 'lucide-react';
import keycloak from '../keycloak';

const KC_URL    = window.location.origin;
const REALM     = 'master';
const CLIENT_ID = 'admin-cli';

const features = [
  { icon: Users,       color: '#6366f1', bg: '#ede9fe', label: 'User Management',    desc: 'Provision, manage and deactivate employee accounts across all realms.' },
  { icon: LayoutGrid,  color: '#0ea5e9', bg: '#e0f2fe', label: 'App Access Control',  desc: 'Grant or revoke per-user app permissions with one click.' },
  { icon: Activity,    color: '#10b981', bg: '#d1fae5', label: 'Real-time Audit',     desc: 'Track every IAM event with detailed logs and timestamps.' },
  { icon: Key,         color: '#f59e0b', bg: '#fef3c7', label: 'Role & Group Management', desc: 'Organise users into groups and assign fine-grained roles.' },
];

const stats = [
  { value: '99.9%', label: 'Uptime SLA' },
  { value: '256-bit', label: 'Encryption' },
  { value: 'SOC 2', label: 'Compliant' },
];

export default function LoginPage({ onAuthenticated }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!username || !password) { setError('Please enter both username and password.'); return; }
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${KC_URL}/realms/${REALM}/protocol/openid-connect/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'password', client_id: CLIENT_ID, username, password }),
      });
      const data = await res.json();
      if (data.access_token) {
        // Persist tokens so page refresh doesn't log the user out
        sessionStorage.setItem('kc_token', data.access_token);
        sessionStorage.setItem('kc_refresh_token', data.refresh_token || '');
        sessionStorage.setItem('kc_id_token', data.id_token || '');

        keycloak.token         = data.access_token;
        keycloak.refreshToken  = data.refresh_token;
        keycloak.idToken       = data.id_token;
        keycloak.authenticated = true;
        keycloak.tokenParsed   = JSON.parse(atob(data.access_token.split('.')[1]));
        if (typeof onAuthenticated === 'function') onAuthenticated();
      } else {
        setError(data.error_description || 'Invalid username or password.');
        setLoading(false);
      }
    } catch {
      setError('Unable to reach the authentication server.');
      setLoading(false);
    }
  };

  return (
    <>
      <style>{`
        * { box-sizing: border-box; margin: 0; padding: 0; }

        .lp-root {
          min-height: 100vh;
          display: flex;
          font-family: 'Inter', sans-serif;
          background: #f8faff;
          color: #0f172a;
        }

        /* ── Left Panel ── */
        .lp-left {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 48px 56px;
          background: linear-gradient(145deg, #1e1b4b 0%, #312e81 40%, #4338ca 100%);
          color: white;
          position: relative;
          overflow: hidden;
        }
        .lp-left::before {
          content: '';
          position: absolute;
          top: -120px; right: -120px;
          width: 400px; height: 400px;
          border-radius: 50%;
          background: rgba(255,255,255,0.04);
        }
        .lp-left::after {
          content: '';
          position: absolute;
          bottom: -80px; left: -80px;
          width: 300px; height: 300px;
          border-radius: 50%;
          background: rgba(255,255,255,0.04);
        }

        .lp-logo {
          display: flex;
          align-items: center;
          gap: 12px;
          position: relative;
          z-index: 1;
        }
        .lp-logo-icon {
          width: 44px; height: 44px;
          border-radius: 12px;
          background: rgba(255,255,255,0.15);
          border: 1px solid rgba(255,255,255,0.2);
          display: flex; align-items: center; justify-content: center;
          backdrop-filter: blur(8px);
        }
        .lp-logo-text { font-size: 1.25rem; font-weight: 800; letter-spacing: -0.02em; }
        .lp-logo-sub  { font-size: 0.72rem; opacity: 0.6; text-transform: uppercase; letter-spacing: 0.1em; margin-top: 2px; }

        /* Hero */
        .lp-hero { position: relative; z-index: 1; }
        .lp-hero h2 {
          font-size: clamp(1.9rem, 3vw, 2.8rem);
          font-weight: 800;
          line-height: 1.15;
          margin-bottom: 16px;
          letter-spacing: -0.02em;
        }
        .lp-hero h2 span { color: #a5b4fc; }
        .lp-hero p { font-size: 1rem; opacity: 0.75; line-height: 1.7; max-width: 420px; }

        /* Features */
        .lp-features {
          display: flex;
          flex-direction: column;
          gap: 16px;
          position: relative;
          z-index: 1;
        }
        .lp-feature {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          padding: 14px 16px;
          border-radius: 12px;
          background: rgba(255,255,255,0.06);
          border: 1px solid rgba(255,255,255,0.1);
          backdrop-filter: blur(8px);
          transition: background 0.2s;
        }
        .lp-feature:hover { background: rgba(255,255,255,0.1); }
        .lp-feature-icon {
          width: 36px; height: 36px; border-radius: 9px; flex-shrink: 0;
          display: flex; align-items: center; justify-content: center;
          background: rgba(255,255,255,0.12);
        }
        .lp-feature-label { font-size: 0.88rem; font-weight: 600; margin-bottom: 3px; }
        .lp-feature-desc  { font-size: 0.78rem; opacity: 0.6; line-height: 1.5; }

        /* Stats */
        .lp-stats {
          display: flex;
          gap: 24px;
          position: relative;
          z-index: 1;
          padding-top: 24px;
          border-top: 1px solid rgba(255,255,255,0.1);
        }
        .lp-stat-value { font-size: 1.3rem; font-weight: 800; letter-spacing: -0.02em; }
        .lp-stat-label { font-size: 0.72rem; opacity: 0.55; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px; }

        /* ── Right Panel ── */
        .lp-right {
          width: 520px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          padding: 48px 56px;
          background: #ffffff;
          position: relative;
        }

        .lp-right::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0;
          height: 4px;
          background: linear-gradient(to right, #6366f1, #8b5cf6, #06b6d4);
        }

        .lp-form-wrap {
          width: 100%;
          max-width: 380px;
        }

        .lp-form-header { margin-bottom: 36px; }
        .lp-form-header h3 {
          font-size: 1.75rem; font-weight: 800; color: #0f172a;
          letter-spacing: -0.02em; margin-bottom: 8px;
        }
        .lp-form-header p { font-size: 0.88rem; color: #64748b; line-height: 1.6; }

        .lp-badge {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 5px 12px; border-radius: 20px;
          background: #ede9fe; color: #6366f1;
          font-size: 0.72rem; font-weight: 600; letter-spacing: 0.05em;
          text-transform: uppercase; margin-bottom: 16px;
        }

        /* Input group */
        .lp-field { margin-bottom: 18px; }
        .lp-label {
          display: block; margin-bottom: 7px;
          font-size: 0.8rem; font-weight: 600;
          color: #475569; letter-spacing: 0.05em; text-transform: uppercase;
        }
        .lp-input-wrap { position: relative; }
        .lp-input {
          width: 100%; padding: 13px 16px; border-radius: 10px;
          border: 1.5px solid #e2e8f0; background: #f8faff;
          font-size: 0.92rem; font-family: inherit; color: #0f172a;
          outline: none; transition: all 0.2s;
          box-sizing: border-box;
        }
        .lp-input:focus { border-color: #6366f1; background: #fff; box-shadow: 0 0 0 3px rgba(99,102,241,0.12); }
        .lp-input::placeholder { color: #94a3b8; }
        .lp-eye {
          position: absolute; right: 14px; top: 50%; transform: translateY(-50%);
          background: none; border: none; cursor: pointer; color: #94a3b8;
          display: flex; padding: 0; transition: color 0.2s;
        }
        .lp-eye:hover { color: #6366f1; }

        /* Error */
        .lp-error {
          display: flex; align-items: center; gap: 8px;
          padding: 10px 14px; border-radius: 8px; margin-bottom: 18px;
          background: #fef2f2; border: 1px solid #fecaca;
          font-size: 0.82rem; color: #dc2626;
        }

        /* Submit */
        .lp-btn {
          width: 100%; padding: 14px; border-radius: 11px; border: none;
          background: linear-gradient(135deg, #6366f1, #8b5cf6);
          color: white; font-size: 0.95rem; font-weight: 700;
          font-family: inherit; cursor: pointer;
          display: flex; align-items: center; justify-content: center; gap: 10px;
          transition: all 0.2s;
          box-shadow: 0 4px 16px rgba(99,102,241,0.35);
          margin-top: 8px;
        }
        .lp-btn:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 6px 24px rgba(99,102,241,0.45);
        }
        .lp-btn:disabled { opacity: 0.65; cursor: not-allowed; }

        .lp-spinner {
          width: 18px; height: 18px;
          border: 2px solid rgba(255,255,255,0.3);
          border-top-color: white; border-radius: 50%;
          animation: lp-spin 0.8s linear infinite;
        }
        @keyframes lp-spin { to { transform: rotate(360deg); } }

        .lp-footer {
          margin-top: 32px; text-align: center;
          font-size: 0.76rem; color: #94a3b8;
        }
        .lp-footer a { color: #6366f1; font-weight: 600; text-decoration: none; }

        /* ── Responsive ── */
        @media (max-width: 900px) {
          .lp-root    { flex-direction: column; }
          .lp-left    { padding: 40px 32px; gap: 32px; }
          .lp-hero h2 { font-size: 1.75rem; }
          .lp-features{ display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
          .lp-right   { width: 100%; padding: 40px 32px; }
          .lp-stats   { gap: 16px; }
        }
        @media (max-width: 600px) {
          .lp-left    { padding: 32px 24px; }
          .lp-features{ grid-template-columns: 1fr; }
          .lp-right   { padding: 32px 24px; }
          .lp-stats   { flex-wrap: wrap; gap: 12px; }
          .lp-form-header h3 { font-size: 1.5rem; }
        }
      `}</style>

      <div className="lp-root">

        {/* ───── Left – Branding & Features ───── */}
        <div className="lp-left">
          {/* Logo */}
          <div className="lp-logo">
            <div className="lp-logo-icon">
              <ShieldCheck size={22} color="white" />
            </div>
            <div>
              <div className="lp-logo-text">IAM Control</div>
              <div className="lp-logo-sub">Identity & Access Management</div>
            </div>
          </div>

          {/* Hero */}
          <div className="lp-hero">
            <h2>
              Centralised Access.<br />
              <span>Total Visibility.</span>
            </h2>
            <p>
              Manage users, control application access, and audit every action — all from one powerful dashboard powered by Keycloak.
            </p>
          </div>

          {/* Features */}
          <div className="lp-features">
            {features.map(({ icon: Icon, label, desc }) => (
              <div key={label} className="lp-feature">
                <div className="lp-feature-icon">
                  <Icon size={17} color="white" />
                </div>
                <div>
                  <div className="lp-feature-label">{label}</div>
                  <div className="lp-feature-desc">{desc}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Stats */}
          <div className="lp-stats">
            {stats.map(({ value, label }) => (
              <div key={label}>
                <div className="lp-stat-value">{value}</div>
                <div className="lp-stat-label">{label}</div>
              </div>
            ))}
          </div>
        </div>

        {/* ───── Right – Login Form ───── */}
        <div className="lp-right">
          <div className="lp-form-wrap">

            {/* Header */}
            <div className="lp-form-header">
              <div className="lp-badge">
                <Lock size={11} /> Admin Access
              </div>
              <h3>Welcome back</h3>
              <p>Sign in with your administrator credentials to manage your organisation's IAM.</p>
            </div>

            {/* Form */}
            <form onSubmit={handleLogin}>

              {error && (
                <div className="lp-error">
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  {error}
                </div>
              )}

              {/* Username */}
              <div className="lp-field">
                <label className="lp-label">Username</label>
                <div className="lp-input-wrap">
                  <input
                    className="lp-input"
                    type="text"
                    placeholder="Enter your username"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    autoComplete="username"
                    autoFocus
                  />
                </div>
              </div>

              {/* Password */}
              <div className="lp-field">
                <label className="lp-label">Password</label>
                <div className="lp-input-wrap">
                  <input
                    className="lp-input"
                    type={showPass ? 'text' : 'password'}
                    placeholder="Enter your password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete="current-password"
                    style={{ paddingRight: '46px' }}
                  />
                  <button type="button" className="lp-eye" onClick={() => setShowPass(p => !p)}>
                    {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <button type="submit" className="lp-btn" disabled={loading}>
                {loading ? (
                  <><div className="lp-spinner" /> Signing in...</>
                ) : (
                  <><Lock size={16} /> Sign In to Dashboard</>
                )}
              </button>
            </form>

            {/* Footer */}
            <div className="lp-footer">
              <p style={{ marginTop: '24px' }}>
                Protected by <strong style={{ color: '#6366f1' }}>Keycloak</strong> · Enterprise Identity Platform
              </p>
              <p style={{ marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                <ShieldCheck size={13} color="#10b981" />
                <span style={{ color: '#10b981', fontWeight: 600 }}>Secure connection</span>
              </p>
            </div>

          </div>
        </div>
      </div>
    </>
  );
}
