// 在这台电脑上找 claude 和 codex。找命令的办法来自 vibe-learning（MIT），版权说明在 LICENSE 里。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
const win = process.platform === 'win32', isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const clean = v => String(v ?? '').trim().replace(/^"(.*)"$/, '$1');

// npm、pnpm 在 Windows 上装的是 .cmd / .ps1 垫片，找到它背后真正的程序；认不出就跳过，不把参数交给 cmd
function behind(file, pkg, entries) {
  const dir = path.dirname(file), near = entries.map(e => path.join(dir, 'node_modules', ...pkg.split('/'), ...e.split('/'))).find(isFile); if (near) return near;
  let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const re = new RegExp(`["']?([^"'\\r\\n]*?[\\\\/]${pkg.replace('/', '[\\\\/]')}[\\\\/][^"'\\r\\n]*?\\.(?:[cm]?js|exe))`, 'g');
  for (const m of text.matchAll(re)) { const raw = m[1].replace(/^.*?(%~?dp0%?|\$basedir)[\\/]?/i, ''), f = path.isAbsolute(raw) ? raw : path.resolve(dir, raw); if (isFile(f)) return f; }
  return null;
}
function desktopCodex() { // Codex 桌面应用（微软商店版）：安装位置要问系统
  const out = [], local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  try { for (const d of execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-AppxPackage -Name 'OpenAI.Codex' | Sort-Object Version -Descending | ForEach-Object { $_.InstallLocation }"], { encoding: 'utf8', timeout: 15000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)) if (d.trim()) out.push(path.join(d.trim(), 'app', 'resources', 'codex.exe')); } catch { /* 没装 */ }
  return [...out, path.join(local, 'OpenAI', 'Codex', 'bin', 'codex.exe')];
}
function editorCodex() { // VS Code、Cursor 的 Codex 插件自带的
  const out = [], ls = d => { try { return fs.readdirSync(d); } catch { return []; } }, os1 = win ? /^windows/i : process.platform === 'darwin' ? /^(darwin|macos)/i : /^linux/i;
  for (const b of ['.vscode', '.cursor', '.windsurf']) { const base = path.join(os.homedir(), b, 'extensions'); for (const e of ls(base).filter(n => /^openai\.chatgpt-/i.test(n)).sort().reverse()) for (const a of ls(path.join(base, e, 'bin')).filter(n => os1.test(n))) out.push(path.join(base, e, 'bin', a, win ? 'codex.exe' : 'codex')); }
  return out;
}
const CLI = {
  claude: { env: 'TRUEINK_CLAUDE', pkg: '@anthropic-ai/claude-code', entries: ['cli.js', 'bin/claude.exe'], more: () => [path.join(os.homedir(), '.local', 'bin', win ? 'claude.exe' : 'claude'), ...(win ? [] : ['/opt/homebrew/bin/claude', '/usr/local/bin/claude'])] },
  codex: { env: 'TRUEINK_CODEX', pkg: '@openai/codex', entries: ['bin/codex.js'], more: () => win ? [...desktopCodex(), ...editorCodex()] : ['/opt/homebrew/bin/codex', '/usr/local/bin/codex', '/Applications/Codex.app/Contents/Resources/codex', ...editorCodex()] },
};
const cache = new Map();
export function findCli(id) {
  const old = cache.get(id); if (old && (old.cmd ? isFile(old.at) : Date.now() - old.when < 15000)) return old.cmd;
  const c = CLI[id], set = clean(process.env[c.env]), dirs = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  if (win) dirs.push(path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'npm'));
  let cmd = null, at = '';
  for (const list of [() => set ? [set] : [], () => dirs.flatMap(d => (win ? ['.exe', '.cmd', '.ps1'] : ['']).map(x => path.join(d, id + x))), c.more]) {
    for (const f of list()) {
      if (!isFile(f)) continue;
      const real = /\.(cmd|bat|ps1)$/i.test(f) ? behind(f, c.pkg, c.entries) : f; if (!real) continue;
      cmd = /\.[cm]?js$/i.test(real) ? { file: process.execPath, args: [real] } : { file: real, args: [] }; at = f; break;
    }
    if (cmd) break;
  }
  cache.set(id, { cmd, at, when: Date.now() }); return cmd;
}
// 从 Claude Code、Codex 或 DeepSeek Harness 的对话里开起来的服务会带上这些，子进程见了会以为自己还在那个对话里
const SESSION = /^(CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|CHILD_SESSION|SESSION_ATTENDED|MESSAGING_SOCKET|MESSAGING_TOKEN|EXECPATH)|CODEX_(SANDBOX|THREAD_ID|TURN_ID|SESSION|INTERNAL|CI$|MANAGED_BY).*|DSH_(SHELL|SESSION_ID|PROFILE|PROFILE_DIR|INSTALL_DIR|NODE_EXECUTABLE))$/;
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !SESSION.test(k)));
export function killTree(child) { // Windows 上只关外层会留下里面的
  if (!child || child.exitCode !== null) return;
  if (win && child.pid) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {}); else child.kill('SIGTERM');
}
