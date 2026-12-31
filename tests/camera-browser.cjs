const { chromium, devices } = require('../web/node_modules/playwright-core');
const ts = require('../web/node_modules/typescript');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../web/src/camera.ts'), 'utf8');
const script = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const executablePath = [process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(p => p && fs.existsSync(p));
if (!executablePath) throw new Error('Set CHROME_PATH to a Chromium browser executable.');
const frontend = path.resolve(__dirname, '../frontend');
const server = http.createServer((req, res) => {
  if (req.url === '/camera.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(script); }
  else if (req.url === '/camera-test') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><meta name="viewport" content="width=device-width"><video></video><script src="/camera.js"></script>'); }
  else {
    const file = path.resolve(frontend, '.' + (req.url === '/' ? '/index.html' : req.url));
    if (!file.startsWith(frontend + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' })[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  }
});
async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ executablePath, headless: true,
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
    for (const device of ['Pixel 7', 'iPhone 13']) {
      const context = await browser.newContext({ ...devices[device], permissions: ['camera'] });
      try {
        const page = await context.newPage();
        await page.goto('http://127.0.0.1:' + server.address().port + '/camera-test');
        const result = await page.evaluate(async () => {
          const video = document.querySelector('video');
          const results = [];
          for (const facing of ['environment', 'user']) {
            const stream = await acquireCamera(facing);
            await showCamera(video, stream);
            results.push({ width: video.videoWidth, ready: video.readyState >= 2,
              inline: video.playsInline, muted: video.muted });
            releaseCamera(stream);
            results[results.length - 1].stopped = stream.getTracks().every(t => t.readyState === 'ended');
            video.srcObject = null;
          }
          return results;
        });
        for (const frame of result) assert.ok(frame.width > 0 && frame.ready && frame.inline && frame.muted && frame.stopped);
        await context.addInitScript(() => { window.Telegram = { WebApp: { initData: 'test', ready() {}, expand() {} } }; });
        await context.route('https://telegram.org/**', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
        await context.route('**/api/**', route => {
          const url = new URL(route.request().url()).pathname;
          const data = url === '/api/me' ? { registered: true, student: { student_number: '12345', first_name: 'علی', last_name: 'رضایی' } }
            : url === '/api/face-reference' ? { requires_reregistration: false, face_embeddings: [[1]] }
            : url === '/api/session/1234' ? { gps_required: false, already_attended: false } : [];
          return route.fulfill({ json: data });
        });
        await page.goto('http://127.0.0.1:' + server.address().port + '/');
        await page.getByRole('button', { name: 'ثبت حضور در کلاس' }).click();
        await page.getByPlaceholder('مثلاً ۴۸۲۱۹۶').fill('1234');
        await page.getByRole('button', { name: 'بررسی کد جلسه' }).click();
        await page.getByRole('button', { name: 'فعال‌کردن دوربین پشت' }).click();
        await page.waitForFunction(() => {
          const video = document.querySelector('.camera-container video');
          return video && video.videoWidth > 0 && video.readyState >= 2 && getComputedStyle(video).visibility === 'visible';
        });
        await page.getByRole('button', { name: 'ثبت عکس محیط کلاس' }).click();
        await page.getByRole('button', { name: 'شروع آزمون با دوربین جلو' }).waitFor();
      } finally { await context.close(); }
    }
    console.log('Camera preview and cleanup passed in Android and iPhone viewport emulation (Chromium).');
  } finally { if (browser) await browser.close(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
