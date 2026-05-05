import KcAdminClient from '@keycloak/keycloak-admin-client';
import keycloak from './keycloak';

const kcAdminClient = new KcAdminClient({
  baseUrl: window.location.origin, // Point to the Vite proxy
  realmName: 'master',            // Default Realm
});

export const setRealmName = (name) => {
  kcAdminClient.setConfig({
    realmName: name
  });
};

/**
 * Ensures the admin client is authorized with the user's current token.
 * We call this before every major admin operation.
 */
export const syncToken = async () => {
  try {
    // Ensure the token is valid for at least 30 more seconds
    await keycloak.updateToken(30);
    
    if (keycloak.token) {
      kcAdminClient.setAccessToken(keycloak.token);
    }
  } catch (err) {
    console.error("Failed to refresh token", err);
    // If refresh fails, the user might need to log in again
    keycloak.login();
  }
  return kcAdminClient;
};

export default kcAdminClient;
