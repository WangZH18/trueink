# TrueInk · 真迹

**AI 润色，还是你写的。** 只动该动的地方，不改变你的意思，也不弄乱排版。

在 Codex 或 Claude Code 里说一句“润色这篇论文”，浏览器会打开你的论文：

- 有把握的句子直接改好，段落旁边画一条细灰线；
- 拿不准的地方标红，在原句下面问你，点一下就换那一句；
- 能降低 AI 率：勾一下，就把像 AI 写的句子挑出来，改成顺畅自然的话，空的地方问你要具体的；
- 学校的要求分成没满足、要核对、已满足三类；没满足的列出是哪几句，点一下就过去，当场改；要核对的写清核对什么；
- 随时看得到还有多少是你的原话，每一句都能改回去；
- 右边随时能看改完的整篇，也能一键复制；
- 存成新文件。表格、图片、公式、脚注、样式留在原处，原文件不动。

每篇论文单独一个，首页能看到全部，随时接着改。数据只存在你自己的电脑上。

## 安装

需要 Node.js 18 或以上。下载后在文件夹里运行：

```bash
node install.mjs
```

第一次打开会先让你选数据放哪；让 AI 帮你装的，它会问你。不挑就用默认的 `.trueink`（Windows 是 `C:\Users\你的名字\.trueink`）。一篇论文一个文件夹。首页最下面写着在哪，能直接打开，也能换地方，以前的论文会一起复制过去。

新开一个对话，把论文给它，说“润色这篇论文”。也可以打 `$trueink`（Codex）、`/trueink`（Claude Code）。Codex 会问能不能在沙箱外运行，同意就行。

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
| 和对话用的一样 | 什么都不用（默认） |
| Claude | 电脑上装好并登录 Claude Code |
| GPT（Codex） | 电脑上装好并登录 Codex |
| Claude（密钥）、DeepSeek、GPT（密钥） | 填一次密钥 |
| 其他模型 | 填接口地址、密钥、型号。Kimi、通义、智谱、本机的 Ollama 等兼容 OpenAI 的都行 |

论文只会发给你选的那一家。密钥只存在你电脑上的 `settings.json` 里。

## 先用自己的论文试一遍

```bash
node test/gates.mjs "你的论文.docx"
node test/formats.mjs "你的论文.tex"   # 别的格式用这个
```

它把每一句都改一下，再检查排版、表格、图片、公式、脚注有没有被碰到。不会改你的文件。

## 现在还不行的

- 扫描的 PDF 读不了；有些用 Overleaf 编译的中文 PDF 也读不出字，请直接用 LaTeX 源文件。
- 不会按学校要求改字体、行距、页边距，保持原来的样子。
- 不改标题、表格里的字、图表名、参考文献和文本框。
- 不保证 AI 率检测的分数。它能挑出像 AI 写的句子并换说法，但测不了分，检测平台怎么判谁也保证不了。整篇都是 AI 写的，靠改救不回来。
- 规则没查出来，不代表意思一定没变。交之前自己再读一遍。

接下来做什么，见 [ROADMAP.md](ROADMAP.md)。

## 致谢

“skill 打开本机页面”的做法、在电脑上找 Claude 和 Codex 的办法，来自 [Vibe Learning](https://github.com/Tasihi89/vibe-learning)（MIT）。

降 AI 率的写法参考了 [aigc-reduce](https://github.com/xiaofenggan01/aigc-reduce)、[说人话](https://github.com/MrGeDiao/shuorenhua)、[humanizer](https://github.com/blader/humanizer)、[Humanizer-zh](https://github.com/op7418/Humanizer-zh)（都是 MIT）。AI 常用词是用 [NLPCC 2025 Task 1](https://github.com/NLP2CT/NLPCC-2025-Task1) 公开的真人和 AI 摘要数出来的，英文的来自 [llm-excess-vocab](https://github.com/berenslab/llm-excess-vocab)（MIT）。

MIT 协议。
