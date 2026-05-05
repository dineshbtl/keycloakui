import Keycloak from 'keycloak-js';

const keycloak = new Keycloak({
  url: window.location.origin,
  realm: 'master',
  clientId: 'admin-cli',
});

export default keycloak;

