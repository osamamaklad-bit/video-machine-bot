// Runs before each `npm start` / `npm run dry`: pulls the latest code from GitHub.
// Never stops the run: offline, no git or local code edits → it just skips.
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
  let dirty = git('diff', '--name-only', 'HEAD').split('\n').filter(Boolean);
  if (dirty.includes('package-lock.json')) { git('checkout', '--', 'package-lock.json'); dirty = dirty.filter(f => f !== 'package-lock.json'); }
  if (dirty.length) skip(`you changed these files locally: ${dirty.join(', ')} (undo with: git checkout -- .)`);
  const before = git('rev-parse', 'HEAD');
  const lockBefore = git('rev-parse', 'HEAD:package-lock.json');
  // Follow GitHub's main exactly. Only tracked code is touched: .env, out/ and data/history.json
  // are untracked, so they stay. Any local commits are kept on a backup branch first.
  git('fetch', '--quiet', 'origin', 'main');
  const remote = git('rev-parse', 'FETCH_HEAD');
  if (before !== remote) {
    let ahead = '';
    try { ahead = git('rev-list', `${remote}..HEAD`); } catch {}
    if (ahead) {
      const backup = `backup-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`;
      git('branch', backup, before);
      console.log(`(local commits saved on branch ${backup})`);
    }
    git('checkout', '--quiet', '--force', '-B', 'main', remote);
    try { git('branch', '--quiet', '--set-upstream-to=origin/main', 'main'); } catch {}
  }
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
