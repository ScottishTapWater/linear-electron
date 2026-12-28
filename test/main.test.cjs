const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

async function start(argv = []) {
  const windows = [];
  let ready;
  const app = Object.assign(new EventEmitter(), {
    setPath() {}, getPath: () => '/tmp/linear-electron-fixture', setName: test.mock.fn(), enableSandbox() {},
    requestSingleInstanceLock: () => true, quit() {}, whenReady: () => new Promise(resolve => { ready = resolve; }),
  });
  class BrowserWindow extends EventEmitter {
    static getAllWindows() { return windows; }
    constructor() {
      super();
      windows.push(this);
      this.urls = [];
      this.webContents = Object.assign(new EventEmitter(), {
        setUserAgent: test.mock.fn(),
        setWindowOpenHandler: handler => { this.openWindow = handler; },
      });
    }
    loadURL(url) { this.urls.push(url); return Promise.resolve(); }
    isMinimized() { return true; }
    restore() { this.restored = true; }
    show() { this.shown = true; }
    focus() { this.focused = true; }
  }
  const electron = {
    app, BrowserWindow, Menu: { setApplicationMenu() {}, buildFromTemplate: value => value },
    session: { defaultSession: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8'), {
    require: name => name === 'electron' ? electron : name.startsWith('.')
      ? require(path.join(__dirname, '../src', name)) : require(name),
    __dirname: path.join(__dirname, '../src'), process: { argv: ['electron', '.', ...argv] }, console,
  });
  return { app, windows, ready: async () => { ready(); await Promise.resolve(); } };
}

test('login keeps the package name and native Electron user agent', async () => {
  const fixture = await start();
  await fixture.ready();
  assert.equal(fixture.app.setName.mock.callCount(), 0);
  assert.equal(fixture.windows[0].webContents.setUserAgent.mock.callCount(), 0);
});

test('cold launch opens the requested Linear page', async () => {
  const fixture = await start(['linear://linear.app/issue/ENG-123?view=activity#comment']);
  await fixture.ready();
  assert.deepEqual(fixture.windows[0].urls, ['https://linear.app/issue/ENG-123?view=activity#comment']);
});

test('cold launch accepts the workspace link emitted by the web client', async () => {
  const fixture = await start(['linear://gosim/issue/GOS-123?view=activity#comment']);
  await fixture.ready();
  assert.deepEqual(fixture.windows[0].urls, ['https://linear.app/gosim/issue/GOS-123?view=activity#comment']);
});

test('a second launch navigates and restores the existing window', async () => {
  const fixture = await start();
  await fixture.ready();
  const win = fixture.windows[0];
  fixture.app.emit('second-instance', {}, ['electron', '.', 'linear://gosim/inbox', '--flag']);
  assert.deepEqual(win.urls, ['https://linear.app/login', 'https://linear.app/gosim/inbox']);
  assert.equal(fixture.windows.length, 1);
  assert.ok(win.restored && win.shown && win.focused);
  fixture.app.emit('second-instance', {}, ['electron', 'linear://evil.test']);
  assert.equal(win.urls.length, 2);
});

test('a link received before the first window is created is retained', async () => {
  const fixture = await start();
  fixture.app.emit('second-instance', {}, ['electron', 'linear://linear.app/inbox']);
  await fixture.ready();
  assert.deepEqual(fixture.windows[0].urls, ['https://linear.app/inbox']);
});

test('protocol links clicked in the app navigate to HTTPS Linear pages', async () => {
  const fixture = await start();
  await fixture.ready();
  const win = fixture.windows[0];
  for (const event of ['will-navigate', 'will-redirect']) {
    let prevented = false;
    win.webContents.emit(event, { preventDefault() { prevented = true; } }, 'linear://linear.app/inbox');
    assert.equal(prevented, true);
    assert.equal(win.urls.at(-1), 'https://linear.app/inbox');
  }
  assert.equal(win.openWindow({ url: 'linear://linear.app/issue/ENG-123' }).action, 'deny');
  assert.deepEqual(fixture.windows[1].urls, ['https://linear.app/issue/ENG-123']);
});
