export const DEFAULT_MULTIPLAYER_SERVER_URL = 'ws://192.168.1.50:8787';
export const DEFAULT_MULTIPLAYER_UNIVERSE_NAME = 'default';

export const SESSION_NICKNAME = 'nickname';
export const SESSION_GUIDEMODE = 'guidemode';
export const SESSION_SERVER_URL = 'multiplayerServerUrl';
export const SESSION_UNIVERSE = 'multiplayerUniverseName';

const UNIVERSE_PATTERN = /^[A-Za-z0-9._-]{1,32}$/;
const SERVER_URL_PATTERN = /^wss?:\/\//;

/*
 * Kiosk entries keep the descriptor values. A kiosk that omits them
 * clears any previous kiosk so the world falls back to the defaults.
 */
export function storeKioskMultiplayerConfig(descriptor) {
  const serverUrl = descriptor['multiplayer_server_url'];
  const universe = descriptor['multiplayer_universe_name'];
  if (typeof serverUrl === 'string' && serverUrl.length > 0) {
    sessionStorage.setItem(SESSION_SERVER_URL, serverUrl);
  } else {
    sessionStorage.removeItem(SESSION_SERVER_URL);
  }
  if (typeof universe === 'string' && universe.length > 0) {
    sessionStorage.setItem(SESSION_UNIVERSE, universe);
  } else {
    sessionStorage.removeItem(SESSION_UNIVERSE);
  }
}

/*
 * Atlas, a direct realm link, and a kiosk without the attributes
 * use the application defaults. A kiosk uses its stored values.
 */
export function resolveMultiplayerEndpoint() {
  let serverUrl = DEFAULT_MULTIPLAYER_SERVER_URL;
  let universe = DEFAULT_MULTIPLAYER_UNIVERSE_NAME;
  if (sessionStorage.getItem('appMode') === APP_MODE_KIOSK) {
    const storedUrl = sessionStorage.getItem(SESSION_SERVER_URL);
    const storedUniverse = sessionStorage.getItem(SESSION_UNIVERSE);
    if (typeof storedUrl === 'string' && SERVER_URL_PATTERN.test(storedUrl)) {
      serverUrl = storedUrl;
    }
    if (typeof storedUniverse === 'string' && UNIVERSE_PATTERN.test(storedUniverse)) {
      universe = storedUniverse;
    }
  }
  return { serverUrl, universe };
}

export function isGuideMode() {
  return sessionStorage.getItem(SESSION_GUIDEMODE) === 'true';
}
