import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import LoginPage from './components/LoginPage';
import './index.css';
import keycloak from './keycloak';

function Root() {
  const [authenticated, setAuthenticated] = useState(null); // null = loading
  const initDone = useRef(false); // guard against React StrictMode double-invoke

  useEffect(() => {
    // StrictMode in dev calls effects twice — skip the second run
    if (initDone.current) return;
    initDone.current = true;

    const storedToken        = sessionStorage.getItem('kc_token')        || undefined;
    const storedRefreshToken = sessionStorage.getItem('kc_refresh_token') || undefined;
    const storedIdToken      = sessionStorage.getItem('kc_id_token')      || undefined;

    // Build init options based on whether we have stored Direct Grant tokens
    const initOptions = { checkLoginIframe: false };

    if (storedToken) {
      // Fast path: restore tokens directly — no SSO iframe round-trip
      initOptions.token        = storedToken;
      initOptions.refreshToken = storedRefreshToken;
      initOptions.idToken      = storedIdToken;
      // Don't set onLoad at all — just validate the provided tokens
    } else {
      // No stored tokens: silently check for an existing browser SSO session (e.g. Google login)
      initOptions.onLoad                     = 'check-sso';
      initOptions.silentCheckSsoRedirectUri  = window.location.origin + '/silent-check-sso.html';
    }

    keycloak
      .init(initOptions)
      .then((auth) => {
        if (auth) {
          // Keep sessionStorage up to date (token may have been refreshed during init)
          sessionStorage.setItem('kc_token',         keycloak.token        || '');
          sessionStorage.setItem('kc_refresh_token', keycloak.refreshToken || '');
          sessionStorage.setItem('kc_id_token',      keycloak.idToken      || '');

          // Auto-refresh token before it expires
          keycloak.onTokenExpired = () => {
            keycloak.updateToken(30)
              .then(() => {
                sessionStorage.setItem('kc_token',         keycloak.token        || '');
                sessionStorage.setItem('kc_refresh_token', keycloak.refreshToken || '');
                sessionStorage.setItem('kc_id_token',      keycloak.idToken      || '');
              })
              .catch(() => {
                // Refresh token also expired — force re-login
                sessionStorage.removeItem('kc_token');
                sessionStorage.removeItem('kc_refresh_token');
                sessionStorage.removeItem('kc_id_token');
                setAuthenticated(false);
              });
          };
        } else {
          // Clear any stale tokens
          sessionStorage.removeItem('kc_token');
          sessionStorage.removeItem('kc_refresh_token');
          sessionStorage.removeItem('kc_id_token');
        }
        setAuthenticated(auth);
      })
      .catch((err) => {
        console.error('Keycloak init failed:', err);
        sessionStorage.removeItem('kc_token');
        sessionStorage.removeItem('kc_refresh_token');
        sessionStorage.removeItem('kc_id_token');
        setAuthenticated(false);
      });
  }, []);

  const handleLogout = () => {
    sessionStorage.removeItem('kc_token');
    sessionStorage.removeItem('kc_refresh_token');
    sessionStorage.removeItem('kc_id_token');
    initDone.current = false;
    keycloak.logout({ redirectUri: window.location.origin });
  };

  // ── Loading state (only shows while keycloak.init() is in-flight) ──
  if (authenticated === null) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--bg-color)', backgroundImage: 'var(--bg-gradient)',
        flexDirection: 'column', gap: '20px',
      }}>
        <div style={{
          width: '44px', height: '44px',
          border: '3px solid rgba(99,102,241,0.2)',
          borderTopColor: '#6366f1', borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <p style={{ color: 'var(--text-secondary)', fontFamily: 'Inter, sans-serif', fontSize: '0.9rem' }}>
          Connecting to IAM...
        </p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!authenticated) {
    return <LoginPage keycloak={keycloak} onAuthenticated={() => setAuthenticated(true)} />;
  }

  return <App onLogout={handleLogout} />;
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
