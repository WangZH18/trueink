// 登记成 Claude Code 和 Codex 的 skill：node install.mjs [--data <数据放哪>]（卸载：node install.mjs remove）
// 程序放在哪都行，skill 目录里只放一份 SKILL.md、app-dir.txt 和给 Codex 看的 agents/openai.yaml。那里已有别的东西就不动。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), home = os.homedir(), gone = process.argv[2] === 'remove', at = process.argv.indexOf('--data');
if (at > 0) {
  const d = process.argv[at + 1]; if (!d) { console.error('--data 后面要写一个文件夹'); process.exit(1); }
  fs.mkdirSync(path.resolve(d), { recursive: true }); fs.writeFileSync(path.join(HERE, 'data-home.txt'), path.resolve(d) + '\n'); console.log(`数据放在 ${path.resolve(d)}`);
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
