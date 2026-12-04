const test = require('node:test');
const assert = require('node:assert/strict');
const { WEB_PREFERENCES, browserUserAgent, isLinearURL, isExternalURL, appLinkURL, launchURL, windowSize } = require('../src/policy.cjs');

test('user agent identifies a browser without triggering Linear desktop detection', () => {
  const browser = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.7977.78 Safari/537.36';
  const desktop = browser.replace(' Chrome/', ' LinearElectron/0.2.0 Chrome/').replace(' Safari/', ' Electron/44.4.1 Safari/');
  assert.equal(browserUserAgent(desktop), browser);
  assert.equal(browserUserAgent(browser), browser);
});

test('only the exact HTTPS Linear origin stays in-app', () => {
  assert.equal(isLinearURL('https://linear.app/login?next=%2F'), true);
  for (const url of ['https://linear.app.evil.test', 'https://evil.test@linear.app', 'http://linear.app', 'https://linear.app:8443', 'javascript:alert(1)', 'file:///tmp/test', 'garbage'])
    assert.equal(isLinearURL(url), false, url);
});
test('external handoff rejects dangerous protocols and credentials', () => {
  assert.equal(isExternalURL('https://example.org/path'), true);
  for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'linear://test', 'https://user:pass@example.org', 'data:text/html,hello'])
    assert.equal(isExternalURL(url), false, url);
});
test('app links preserve the Linear route, query and fragment', () => {
  const route = 'linear.app/team/issue/ENG-123/a%20title?view=activity&next=%2Finbox#comment-123';
  assert.equal(appLinkURL(`linear://${route}`), `https://${route}`);
  assert.equal(appLinkURL(`https://${route}`), `https://${route}`);
  assert.equal(appLinkURL('linear://linear.app'), 'https://linear.app');
});
test('current web-client links use the workspace or route as the authority', () => {
  assert.equal(appLinkURL('linear://gosim/issue/GOS-123/a%20title?view=activity#comment-123'),
    'https://linear.app/gosim/issue/GOS-123/a%20title?view=activity#comment-123');
  assert.equal(appLinkURL('linear://gosim/reviews'), 'https://linear.app/gosim/reviews');
  assert.equal(appLinkURL('linear://auth/redirect?code=example'), 'https://linear.app/auth/redirect?code=example');
  assert.equal(appLinkURL('linear://my-workspace_2/inbox'), 'https://linear.app/my-workspace_2/inbox');
});
test('app links reject other origins, credentials and unsafe schemes', () => {
  for (const url of ['linear://linear.app.evil.test/issue/ENG-123', 'linear://evil.test/linear.app',
    'linear://user:pass@linear.app/issue/ENG-123', 'linear://linear.app:8443/test',
    'linear://user@gosim/issue/GOS-123', 'linear://gosim:443/inbox',
    'linear://linear.app//evil.test', 'linear://%2f%2fevil.test/inbox',
    'linear:///linear.app/test', 'linear:linear.app/test', 'https://evil.test',
    'http://linear.app/test', 'file:///etc/passwd', 'javascript:alert(1)', 'garbage']) {
    assert.equal(appLinkURL(url), null, url);
  }
});
test('launch arguments find a validated URL without assuming its position', () => {
  assert.equal(launchURL(['/usr/bin/electron', '.', '--flag', 'linear://linear.app/issue/ENG-123', '--other']),
    'https://linear.app/issue/ENG-123');
  assert.equal(launchURL(['/opt/linear-electron/linear-electron', 'https://linear.app/inbox']), 'https://linear.app/inbox');
  assert.equal(launchURL(['linear://evil.test/test', '--url=linear://linear.app/test']), null);
  assert.equal(launchURL([]), null);
});
test('renderer sandbox and isolation stay enabled', () => {
  assert.equal(WEB_PREFERENCES.sandbox, true);
  assert.equal(WEB_PREFERENCES.contextIsolation, true);
  assert.equal(WEB_PREFERENCES.webSecurity, true);
  assert.equal(WEB_PREFERENCES.nodeIntegration, false);
  assert.equal(WEB_PREFERENCES.webviewTag, false);
});
test('window dimensions have sensible bounds', () => {
  assert.deepEqual(windowSize(), { width: 1100, height: 800 });
  assert.deepEqual(windowSize(null), { width: 1100, height: 800 });
  assert.deepEqual(windowSize({ width: -1, height: 1e8 }), { width: 640, height: 1600 });
});
