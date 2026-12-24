# TrueInk · 真迹

润色论文，不改变你的意思，也不弄乱排版。

在 Claude Code、Codex 或 DeepSeek Harness 里说一句“润色这篇论文”，浏览器会打开你的论文：

- 有把握的句子直接改好，删了哪些字、换成什么，在原处标出来；
- 拿不准的地方标红，在原句下面问你，点一下就换那一句；
- 要求里写一句“去掉 AI 腔”，就把像 AI 写的句子也改得顺畅自然，空的地方问你要具体的；
- 学校的要求分成没满足、要核对、已满足三类；没满足的列出是哪几句，点一下就过去，当场改；要核对的写清核对什么；
- 随时看得到还有多少是你的原话，每一句都能改回去；
- 右边随时能看改完的整篇，也能一键复制；
- 存成新文件。表格、图片、公式、脚注、样式留在原处，原文件不动。

每篇论文单独一个，首页能看到全部，随时接着改。数据只存在你自己的电脑上。

## 安装

需要 Node.js 18 或以上。Claude Code、Codex、DeepSeek Harness 都能用，一条命令三个一起装好。

让 AI 帮你装，把这句话发给它：

> 把 https://github.com/WangZH18/trueink 下载到我电脑上，照 README 的“安装”帮我装好。先问我数据放哪个文件夹。

自己装，下载后在文件夹里运行：

```bash
node install.mjs
```

| 工具 | 装到哪 | 怎么叫出来 | 第一次会问你什么 |
|---|---|---|---|
| Claude Code | `~/.claude/skills/trueink` | 说“润色这篇论文”，或打 `/trueink` | 能不能运行这条命令，点同意 |
| Codex | `~/.agents/skills/trueink-polish-paper` | 说“润色这篇论文”，或打 `$trueink` 选弹出来的那个 | 能不能在沙箱外运行，点同意 |
| DeepSeek Harness | 和 Codex 共用一份 | 说“润色这篇论文”，或打 `/trueink` 选弹出来的那个 | 能不能用 `danger-full-access` 运行这一条，点同意 |

要在沙箱外运行，是因为它得在你电脑上开一个网页、把论文存进你选的文件夹。名字里带 `polish-paper`，是因为新版 Codex 只给 AI 看技能的名字，不写清楚它不会自动用。

更新：下载新的盖上去，再运行一次 `node install.mjs`。卸载：`node install.mjs remove`，论文和修改记录不会删。

第一次打开会先让你选数据放哪；让 AI 帮你装的，它会问你。不挑就用默认的 `.trueink`（Windows 是 `C:\Users\你的名字\.trueink`）。一篇论文一个文件夹。首页最下面写着在哪，能直接打开，也能换地方，以前的论文会一起复制过去。

不想开对话，就直接打开首页：

```bash
node trueink.mjs
```

## 能改哪些文件

| 文件 | 存出来是什么 |
|---|---|
| Word `.docx` | 新的 `.docx`，排版不动 |
| 老 Word `.doc`、WPS `.wps` | 新的 `.docx`。电脑上要有 Word、WPS 或 LibreOffice 帮忙转 |
| LaTeX `.tex`，或整个项目的 `.zip`（Overleaf 能直接下载） | 同样的 `.tex` 或 `.zip`，公式、命令、引用不动 |
| Markdown `.md`、纯文本 `.txt` | 同样的格式 |
| PDF `.pdf` | 一份 Word 修改对照表：第几页、原句、改后。PDF 改不回去，照着改原稿 |

只改一小段，就在首页点“粘一段文字”。

Google 文档、腾讯文档、飞书：先下载成 Word。

## 用你自己的模型

什么都不用配：默认就用你对话里那个 AI，页面上会写着是哪个模型改的。

想分开也行，比如对话用 DeepSeek，润色用 Claude。在首页「润色用」里选一次就记住：

| 选哪个 | 要准备什么 |
|---|---|
| 和对话用的一样 | 什么都不用（默认）。用 DeepSeek Harness 时，对话里改不用填；从首页改要填一次 DeepSeek 密钥，它自己存的那份别的程序读不到 |
| Claude | 电脑上装好并登录 Claude Code |
| GPT（Codex） | 电脑上装好并登录 Codex |
| Claude（密钥）、DeepSeek、GPT（密钥） | 填一次密钥。接口地址已经填好官方的，用中转的可以换成自己的；型号点一下能选常用的，也能直接打字 |
| 其他模型 | 填接口地址、密钥、型号。Kimi、通义、智谱、本机的 Ollama 等兼容 OpenAI 的都行 |

存之前会让它真的回答一句，答不上来就告诉你为什么，不会存。论文只会发给你选的那一家。密钥只存在你电脑上的 `settings.json` 里。

## 先用自己的论文试一遍

```bash
node test/gates.mjs "你的论文.docx"
node test/formats.mjs "你的论文.tex"   # 别的格式用这个
```

它把每一句都改一下，再检查排版、表格、图片、公式、脚注有没有被碰到。不会改你的文件。

## 现在还做不到的

- **扫描的 PDF 改不了。**它其实是一张张照片，程序读不到里面的字。有些 Overleaf 导出的中文 PDF 也读不出来，请直接放 LaTeX 源文件。
- **排版要你自己调。**学校要求宋体小四、1.5 倍行距，它会提醒你核对，但不会替你改，要在 Word 里自己设。
- **只改正文。**题目、各级标题、表格、图表名、参考文献和文本框里的字都不动。
- **测不了 AI 率，也不保证能降多少。**它只能把像 AI 写的句子改得顺畅自然，数字以学校的平台为准。
- **交之前自己再读一遍。**它会查数字、语气、否定词有没有被改掉，但不是每一种意思变化都查得出来。

接下来做什么，见 [ROADMAP.md](ROADMAP.md)。

## 致谢

“skill 打开本机页面”的做法、在电脑上找 Claude 和 Codex 的办法，来自 [Vibe Learning](https://github.com/Tasihi89/vibe-learning)（MIT）。

去 AI 腔的写法参考了 [aigc-reduce](https://github.com/xiaofenggan01/aigc-reduce)、[说人话](https://github.com/MrGeDiao/shuorenhua)、[humanizer](https://github.com/blader/humanizer)、[Humanizer-zh](https://github.com/op7418/Humanizer-zh)（都是 MIT）。AI 常用词是用 [NLPCC 2025 Task 1](https://github.com/NLP2CT/NLPCC-2025-Task1) 公开的真人和 AI 摘要数出来的，英文的来自 [llm-excess-vocab](https://github.com/berenslab/llm-excess-vocab)（MIT）。

MIT 协议。
