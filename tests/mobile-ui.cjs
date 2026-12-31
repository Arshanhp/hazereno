const { chromium } = require('../web/node_modules/playwright-core');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../frontend');
const candidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
];
const executablePath = candidates.find(p => p && fs.existsSync(p));
if (!executablePath) throw new Error('Set CHROME_PATH to a Chromium browser executable.');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(req.url.split('?')[0]);
  const file = path.resolve(root, '.' + (name === '/' ? '/index.html' : name));
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404); res.end(); return;
  }
  res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath, headless: true });
    for (const [width, height] of [[320, 800], [375, 800], [390, 800], [667, 375], [768, 1024], [1024, 800]]) {
      for (const role of ['guest', 'student', 'teacher', 'admin']) {
        const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 768, hasTouch: width < 768 });
        try {
          await context.addInitScript(({ role }) => {
            if (role === 'student') window.Telegram = { WebApp: { initData: 'test', ready() {}, expand() {} } };
            if (role === 'teacher' || role === 'admin') localStorage.setItem('hazereno_teacher_token', 'test');
          }, { role });
          await context.route('https://telegram.org/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
          await context.route('**/api/**', route => {
            const url = new URL(route.request().url()).pathname;
            const data = url === '/api/teacher/me' ? { username: 'professor', is_admin: role === 'admin' }
              : url === '/api/me' ? { registered: true, student: { student_number: '40123456', first_name: 'علی', last_name: 'رضایی' } }
              : url === '/api/face-reference' ? { requires_reregistration: false }
              : url === '/api/face-model' ? { id: 'test', label: 'Buffalo', dimensions: 512, installed: true }
              : url === '/api/admin/overview' ? { teachers: 2, students: 30, courses: 4, sessions: 5 } : [];
            return route.fulfill({ json: data });
          });
          const page = await context.newPage();
          const errors = [];
          page.on('pageerror', error => errors.push(error.message));
          await page.goto('http://127.0.0.1:' + server.address().port + '/');
          await page.waitForFunction(() => !document.querySelector('.boot-screen'));
          const check = async () => {
            const size = await page.evaluate(() => ({
              viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth
            }));
            assert.ok(size.document <= size.viewport + 2 && size.body <= size.viewport + 2,
              'Horizontal overflow: ' + JSON.stringify({ width, role, ...size }));
            assert.deepEqual(errors, [], 'Browser errors: ' + role);
          };
          await check();
          const tabs = role === 'student' ? ['کلاس‌های من', 'پیام‌ها', 'حساب کاربری']
            : role === 'teacher' ? ['درس‌ها', 'جلسه‌ها', 'پیام‌رسانی']
            : role === 'admin' ? ['استادان', 'دانشجویان'] : [];
          for (const tab of tabs) {
            const button = page.locator('.side-nav').getByRole('button', { name: tab, exact: true });
            await button.click({ timeout: 4000 });
            assert.match(await button.getAttribute('class'), /active/);
            await check();
          }
        } finally { await context.close(); }
      }
    }
    console.log('Responsive navigation passed at all six viewport sizes for four roles.');
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
