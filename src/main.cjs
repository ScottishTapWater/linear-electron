const { app, BrowserWindow, Menu, session, dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { WEB_PREFERENCES, browserUserAgent, isLinearURL, isExternalURL, appLinkURL, launchURL, windowSize } = require('./policy.cjs');

const selfTest = process.argv.includes('--self-test');
const smoke = process.argv.includes('--smoke-test');
const installed = require('../package.json').linearInstalled === true;
const root = path.resolve(__dirname, '..');
// No reuse of the Tauri app's cookies, credentials, or settings.
app.setPath('userData', (selfTest || smoke)
  ? fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'linear-electron-test-'))
  : installed
  ? path.join(app.getPath('appData'), 'linear-electron')
  : path.join(root, smoke ? '.smoke-profile' : '.profile'));
app.setName('Linear Electron');
app.enableSandbox();
const statePath = path.join(app.getPath('userData'), 'window-state.json');

function readState() {
  try { return JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch { return {}; }
}

function createWindow(url = 'https://linear.app/login') {
  const win = new BrowserWindow({
    ...windowSize(readState()),
    title: 'Linear Electron',
    icon: path.join(root, 'packaging', 'linear-electron.png'),
    autoHideMenuBar: true,
    webPreferences: { ...WEB_PREFERENCES },
  });
  let externalPrompt = false;
  async function offerExternal(url) {
    if (smoke || externalPrompt || !isExternalURL(url)) return;
    externalPrompt = true;
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question', title: 'Open in your browser?',
        message: `Leave Linear for ${new URL(url).origin}?`,
        detail: 'This prototype keeps non-Linear pages in your default browser. Browser login sessions are not shared with this app.',
        buttons: ['Cancel', 'Open browser'], defaultId: 0, cancelId: 0,
      });
      if (response === 1) await shell.openExternal(url);
    } catch (error) { console.error('Could not open browser:', error.message); }
    finally { externalPrompt = false; }
  }
  for (const event of ['will-navigate', 'will-redirect']) {
    win.webContents.on(event, (e, target) => {
      if (!isLinearURL(target)) {
        e.preventDefault();
        const link = appLinkURL(target);
        if (link) win.loadURL(link).catch(error => console.error('Page load failed:', error.message));
        else void offerExternal(target);
      }
    });
  }
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    const link = appLinkURL(target);
    if (link) createWindow(link);
    else void offerExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-attach-webview', e => e.preventDefault());
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('Renderer exited:', details.reason);
  });
  win.on('close', () => {
    try {
      fs.mkdirSync(path.dirname(statePath), { recursive: true, mode: 0o700 });
      fs.writeFileSync(statePath, JSON.stringify(win.getNormalBounds()), { mode: 0o600 });
    } catch (error) { console.error('Could not save window size:', error.message); }
  });
  // Linear otherwise assumes its official desktop bridge exists and crashes.
  win.webContents.setUserAgent(browserUserAgent(win.webContents.getUserAgent()));
  win.loadURL(url).catch(error => console.error('Page load failed:', error.message));
  return win;
}

if (process.argv.includes('--profile-path')) {
  console.log(app.getPath('userData'));
  app.exit(0);
} else if (process.argv.includes('--app-version')) {
  console.log(app.getVersion());
  app.exit(0);
} else if (selfTest) {
  app.whenReady().then(() => require('./self-test.cjs')())
    .then(() => app.exit(0)).catch(error => { console.error(error); app.exit(1); });
} else if (!app.requestSingleInstanceLock()) app.quit();
else {
  let initialURL = launchURL(process.argv) || 'https://linear.app/login';
  app.on('second-instance', (_event, argv) => {
    const link = launchURL(argv);
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (link) win.loadURL(link).catch(error => console.error('Page load failed:', error.message));
      if (win.isMinimized()) win.restore(); win.show(); win.focus();
    } else if (link) initialURL = link;
  });
  app.whenReady().then(async () => {
    // No implicit grants to remote content; optional desktop features can be
    // added with explicit permission prompts after the login prototype works.
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'File', submenu: [
        { label: 'New Window', accelerator: 'CommandOrControl+Shift+N', click: () => createWindow() },
        { role: 'close' }, { role: 'quit' },
      ] },
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
    ]));
    const win = createWindow(initialURL);
    if (smoke) {
      try { await require('./smoke.cjs')(win, root); app.exit(0); }
      catch (error) { console.error('SMOKE FAIL:', error.message); app.exit(1); }
    }
  }).catch(error => { console.error(error); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
}
