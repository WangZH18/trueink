// 数据放在哪：论文、修改记录、密钥都在一个文件夹里。第一次用先让用户选，选过就记在 data-home.txt
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), NOTE = path.join(HERE, 'data-home.txt'), OWN = os.homedir();
export const DEFAULT = path.join(OWN, '.trueink');
const picked = () => { try { return fs.readFileSync(NOTE, 'utf8').trim(); } catch { return ''; } };
const papers = d => { try { return fs.readdirSync(d).some(f => fs.existsSync(path.join(d, f, 'state.json'))); } catch { return false; } };
export const place = () => process.env.TRUEINK_HOME || picked() || DEFAULT;
export const chosen = () => !!(process.env.TRUEINK_HOME || picked()) || papers(DEFAULT); // 以前没问过就用起来的，也算选过
// 选中的文件夹里已经有别的东西，就在里面单开一个，不混在一起
export const inside = d => { try { const l = fs.readdirSync(d); return !l.length || l.includes('settings.json') || papers(d) || /trueink$/i.test(d) ? d : path.join(d, 'TrueInk'); } catch { return d; } };
export function movePlace(want) { // 以前的论文一起带过去，已有的不盖，旧的不删
  let t = String(want || '').trim().replace(/^["“']|["”']$/g, ''); if (/^~(?=$|[\\/])/.test(t)) t = path.join(OWN, t.slice(1)); if (t === 'default') t = DEFAULT;
  if (!t || !path.isAbsolute(t)) throw new Error('要写完整的位置，比如 ' + (process.platform === 'win32' ? 'D:\\TrueInk' : path.join(OWN, 'TrueInk')));
  const to = path.resolve(t), from = place(), out = r => r.startsWith('..') || path.isAbsolute(r); if (!out(path.relative(HERE, to))) throw new Error('别放在程序文件夹里，更新的时候会一起没了，换个地方');
  if (process.env.TRUEINK_HOME && process.env.TRUEINK_HOME !== to) throw new Error('位置是 TRUEINK_HOME 定的，在这里换不了');
  try { fs.mkdirSync(to, { recursive: true }); const f = path.join(to, '.try'); fs.writeFileSync(f, ''); fs.rmSync(f); } catch { throw new Error('这个文件夹写不进去，换一个'); }
  let moved = 0; if (from !== to && out(path.relative(from, to)) && fs.existsSync(from)) for (const f of fs.readdirSync(from)) if (f !== 'server.log' && !fs.existsSync(path.join(to, f))) { fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true }); if (fs.existsSync(path.join(to, f, 'state.json'))) moved++; }
  if (!process.env.TRUEINK_HOME) fs.writeFileSync(NOTE, to + '\n'); return { to, from, moved };
}
// 弹出电脑自己的选文件夹窗口。没选返回空；这台电脑弹不出来就报错，让他自己填
export function pickFolder() {
  const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;Add-Type -AssemblyName System.Windows.Forms;$f=New-Object Windows.Forms.Form;$f.TopMost=$true;$d=New-Object Windows.Forms.FolderBrowserDialog;$d.Description='TrueInk';if($d.ShowDialog($f) -eq 'OK'){[Console]::Write($d.SelectedPath)}`;
  const [c, a] = process.env.TRUEINK_PICK ? [process.execPath, [process.env.TRUEINK_PICK]] : process.platform === 'win32' ? ['powershell.exe', ['-NoProfile', '-STA', '-EncodedCommand', Buffer.from(ps, 'utf16le').toString('base64')]]
    : process.platform === 'darwin' ? ['osascript', ['-e', 'tell application "System Events" to activate', '-e', 'tell application "System Events" to POSIX path of (choose folder)']] : ['zenity', ['--file-selection', '--directory']];
  return new Promise((ok, no) => { let out = '', err = ''; const p = spawn(c, a, { windowsHide: true, timeout: 6e5 }), bad = () => no(new Error('这台电脑弹不出选文件夹的窗口，把位置写在左边就行')); p.on('error', bad); p.stdout.on('data', x => { out += x; }); p.stderr.on('data', x => { err += x; });
    p.on('close', n => { const d = out.trim().replace(/(?<=.)[\\/]$/, ''); if (d) return ok(/^[A-Za-z]:$/.test(d) ? d + '\\' : d); n && !/-128|cancel/i.test(err) && c !== 'zenity' ? bad() : ok(''); }); });
}
