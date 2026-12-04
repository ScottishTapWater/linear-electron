const WEB_PREFERENCES = Object.freeze({
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  contextIsolation: true,
  sandbox: true,
  webSecurity: true,
  allowRunningInsecureContent: false,
  webviewTag: false,
});

function browserUserAgent(userAgent) {
  return userAgent.replace(/ (?:LinearElectron|Electron)\/\S+/g, '');
}

function isLinearURL(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'linear.app'
      && !url.username && !url.password && (!url.port || url.port === '443');
  } catch { return false; }
}

function isExternalURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

function appLinkURL(value) {
  if (isLinearURL(value)) return new URL(value).href;
  try {
    const url = new URL(value);
    if (url.protocol !== 'linear:' || url.username || url.password || url.port) return null;
    // Linear's web client puts the workspace or route in the authority.
    // Keep that component in the path, always on the fixed Linear origin.
    const route = url.hostname === 'linear.app' ? url.pathname
      : /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(url.hostname) ? `/${url.hostname}${url.pathname}` : null;
    if (route === null || route.startsWith('//')) return null;
    const target = `https://linear.app${route}${url.search}${url.hash}`;
    return isLinearURL(target) ? target : null;
  } catch { return null; }
}

function launchURL(argv) {
  return argv.map(appLinkURL).find(Boolean) || null;
}

function windowSize(state = {}) {
  if (!state || typeof state !== 'object') state = {};
  return {
    width: Number.isFinite(state.width) ? Math.max(640, Math.min(2560, state.width)) : 1100,
    height: Number.isFinite(state.height) ? Math.max(480, Math.min(1600, state.height)) : 800,
  };
}

module.exports = { WEB_PREFERENCES, browserUserAgent, isLinearURL, isExternalURL, appLinkURL, launchURL, windowSize };
