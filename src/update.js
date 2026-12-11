// Runs before each `npm start` / `npm run dry`: pulls the latest code from GitHub.
// Never stops the run: offline, no git, local edits or a diverged branch → it just skips.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const skip = why => { console.log(`(update skipped: ${why})`); process.exit(0); };

if (process.env.AUTO_UPDATE === 'off') skip('AUTO_UPDATE=off');
if (!fs.existsSync(new URL('../.git', import.meta.url))) skip('not a git clone');

try {
  // npm install often rewrites package-lock.json; that's not a real edit, so reset it.
  let dirty = git('status', '--porcelain', '--untracked-files=no').split('\n').filter(Boolean).map(l => l.slice(3));
  if (dirty.includes('package-lock.json')) { git('checkout', '--', 'package-lock.json'); dirty = dirty.filter(f => f !== 'package-lock.json'); }
  if (dirty.length) skip(`you changed these files locally: ${dirty.join(', ')} (undo with: git checkout -- .)`);
  const before = git('rev-parse', 'HEAD');
  const lockBefore = git('rev-parse', 'HEAD:package-lock.json');
  git('pull', '--ff-only', '--quiet');
  const after = git('rev-parse', 'HEAD');
  if (before === after) { console.log('Code is up to date.'); process.exit(0); }
  console.log(`Updated code: ${before.slice(0, 7)} → ${after.slice(0, 7)}`);
  if (git('rev-parse', 'HEAD:package-lock.json') !== lockBefore) {
    console.log('Dependencies changed, running npm install…');
    execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
  }
} catch (err) {
  skip(String(err.stderr || err.message).split('\n')[0] || 'git failed');
}
