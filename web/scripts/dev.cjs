const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const compile = spawnSync('tsc', ['-p', 'tsconfig.json'], { cwd: root, stdio: 'inherit' });
if (compile.status !== 0) process.exit(compile.status || 1);
spawnSync(process.execPath, ['scripts/copy-build.cjs'], { cwd: root, stdio: 'inherit' });
const vite = spawn('vite', ['--host', '0.0.0.0'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
const compiler = spawn('tsc', ['-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' });
const output = path.join(root, '..', 'frontend', 'hazereno.js');
let timer = null;
try {
  fs.watch(output, () => {
    clearTimeout(timer);
    timer = setTimeout(() => spawnSync(process.execPath, ['scripts/copy-build.cjs'], { cwd: root, stdio: 'inherit' }), 250);
  });
} catch (error) {
  console.warn('Could not watch compiled output; run npm run build after editing TSX.', error.message);
}
function shutdown() { vite.kill('SIGTERM'); compiler.kill('SIGTERM'); process.exit(0); }
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
vite.on('exit', code => { compiler.kill('SIGTERM'); process.exit(code || 0); });
