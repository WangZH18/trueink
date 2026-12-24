// 登记成 Claude Code 和 Codex 的 skill：node install.mjs [--data <数据放哪>]（卸载：node install.mjs remove）
// 程序放在哪都行，skill 目录里只放一份 SKILL.md、app-dir.txt 和给 Codex 看的 agents/openai.yaml。那里已有别的东西就不动。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), home = os.homedir(), gone = process.argv[2] === 'remove', at = process.argv.indexOf('--data');
if (at > 0) {
  const d = process.argv[at + 1]; if (!d) { console.error('--data 后面要写一个文件夹'); process.exit(1); }
  const note = path.join(HERE, 'data-home.txt'), to = path.resolve(d); let from = path.join(home, '.trueink'); try { from = fs.readFileSync(note, 'utf8').trim() || from; } catch { /* 没换过 */ }
  spawnSync(process.execPath, [path.join(HERE, 'trueink.mjs'), 'stop']); fs.mkdirSync(to, { recursive: true }); let moved = 0; // 以前的论文一起带过去，已有的不盖，旧的不删
  const rel = path.relative(from, to); if ((rel.startsWith('..') || path.isAbsolute(rel)) && fs.existsSync(from)) for (const f of fs.readdirSync(from)) if (f !== 'server.log' && !fs.existsSync(path.join(to, f))) { fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true }); moved++; }
  fs.writeFileSync(note, to + '\n'); console.log(`数据放在 ${to}`); if (moved) console.log(`以前的已经复制过去。旧的还在 ${from}，确认没问题再自己删`);
}
const text = fs.readFileSync(path.join(HERE, 'SKILL.md'), 'utf8').replace(/^(---\r?\n[\s\S]*?\r?\n---\r?\n)/, (m) => `${m}\n> 程序文件夹 \`$TI\`：\`${HERE}\`\n`);
for (const [who, base] of [['Codex', '.agents'], ['Claude Code', '.claude']]) {
  const dir = path.join(home, base, 'skills', 'trueink'), mine = fs.existsSync(path.join(dir, 'app-dir.txt'));
  if (path.resolve(dir) === HERE) { console.log(`${who}：程序就在 skill 目录里，不用登记`); continue; }
  if (gone) { if (mine) fs.rmSync(dir, { recursive: true }); console.log(`${who}：${mine ? '已移除' : '没有装过'}`); continue; }
  if (fs.existsSync(dir) && !mine) { console.log(`${who}：${dir} 已有别的东西，没有动`); continue; }
  fs.mkdirSync(path.join(dir, 'agents'), { recursive: true }); fs.writeFileSync(path.join(dir, 'SKILL.md'), text); fs.writeFileSync(path.join(dir, 'app-dir.txt'), HERE + '\n'); fs.copyFileSync(path.join(HERE, 'agents', 'openai.yaml'), path.join(dir, 'agents', 'openai.yaml'));
  console.log(`${who}：已登记到 ${dir}`);
}
if (!gone) console.log('新开一个对话，说“润色这篇论文”，或者打 $trueink（Codex）、/trueink（Claude Code）。');
