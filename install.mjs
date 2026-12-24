// 登记成 Claude Code 和 Codex 的 skill：node install.mjs [--data <数据放哪>]（卸载：node install.mjs remove）
// 程序放在哪都行，skill 目录里只放一份 SKILL.md、app-dir.txt 和给 Codex 看的 agents/openai.yaml。那里已有别的东西就不动。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chosen, movePlace, DEFAULT } from './place.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), home = os.homedir(), gone = process.argv[2] === 'remove', at = process.argv.indexOf('--data');
if (at > 0) {
  if (!process.argv[at + 1]) { console.error('--data 后面要写一个文件夹'); process.exit(1); } spawnSync(process.execPath, [path.join(HERE, 'trueink.mjs'), 'stop']);
  try { const w = process.argv[at + 1], r = movePlace(w === 'default' || /^~/.test(w) ? w : path.resolve(w)); console.log(`数据放在 ${r.to}`); if (r.moved) console.log(`以前的已经复制过去。旧的还在 ${r.from}，确认没问题再自己删`); } catch (e) { console.error(e.message); process.exit(1); }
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
if (!gone && !chosen()) console.log(`还没定数据放哪。AI 帮忙装的，先问用户一句：论文、修改记录和密钥放在电脑的哪个文件夹？没想法就用 ${DEFAULT}。\n定了就运行 node "${path.join(HERE, 'install.mjs')}" --data "<文件夹>"，用默认的写 --data default。也可以先不管，第一次打开首页时再选。`);
if (!gone) console.log('新开一个对话，说“润色这篇论文”，或者打 $trueink（Codex）、/trueink（Claude Code）。');
