<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.svg">
    <img src="docs/readme/hero-light.svg" width="880" alt="TrueInk 真迹。墨迹是你的，朱笔只改病句。">
  </picture>
</p>

<p align="center">
  论文润色工具，在你的原稿上一句一句改。<br>
  有把握的直接改，拿不准的停下来问你。<br>
  表格、公式、图片，都留在原处。
</p>

<p align="center">
  <a href="#从头改一篇">看它怎么改</a>　·　<a href="#安装">安装</a>　·　<a href="#能改哪些文件">支持的格式</a>　·　<a href="#现在还做不到的">做不到的</a>
</p>

<p align="center">
  <img src="docs/readme/demo.webp" width="840" alt="动图：说一句“润色这篇论文”，改动出现在原文里；拿不准的地方在原句下面提问，定不下来就先问它；不满意的几句拖着选中，说“再短一点”，不喜欢再退回去；最后存成新的 Word。">
</p>

<!-- 视频放这里。成片出来后，封面存成 docs/readme/video.png，把下面三行的注释去掉，换上 B 站的链接：
<p align="center">
  <a href="https://www.bilibili.com/video/BV号"><img src="docs/readme/video.png" width="840" alt="看完整演示"></a>
</p>
-->

## 只想改几个病句，它还你一篇新文章

导师让你把论文再改改。你贴给 AI，写上一句“写得像学生一点，别那么重的 AI 味”，它吐回来一整篇。

哪里动过，得你自己找：拿着两份稿子一句一句对，一处一处标。对到最后，不满意的其实就那么几句。再让它改，又是一整篇：刚才改好的，这回又变了；“3 个食堂”成了“5 个”，“可能”也不见了。

TrueInk 不另写一篇，只在你的原稿上落笔。每一句都能单独改，不满意哪句，就只动哪句。

| | 把论文贴给 AI | 用 TrueInk |
|---|---|---|
| **拿回来的** | 一篇新文字 | 你的原稿，删了什么、换成什么，都标在原处 |
| **没把握的地方** | 可能不声不响就替你写了 | 停下来问你 |
| **有几句不满意** | 再来一遍，别的句子也跟着变 | 选中那几句再改，别的不动，也能退回去 |
| **再改一句要花的** | 整篇再吐一遍 | 只发这一句和前后各两句，只回一句 |
| **AI 爱用的词** | 容易越改越多 | 自带一份词表，改的时候避开 |
| **Word 排版** | 粘回去重新调 | 只换字，别的不动 |

## 从头改一篇

图里都是真的页面。论文是编的，食堂、数字和文献也是；图里的改动和回答，是为这篇例子事先写好的。

### 一、说一句话

在 Claude Code、Codex 或 DeepSeek Harness 里，把论文给它，说：

> 润色这篇论文，学校的要求在这个文件里。

浏览器会自己打开，论文就在里面。

### 二、有把握的，改在原处

<img src="docs/readme/changes.png" alt="改动直接标在论文里：删掉的字灰底划线，换上的字是红色">

划掉的是删去的字，红的是换上的字。最下面一直写着，还有多少是你的原话。

### 三、拿不准的，停下来问你

<img src="docs/readme/ask.png" alt="前面写 3 个食堂，这里写 4 个，页面在原句下面问哪个对。作者先让它核对，它说第一段和表 1 都是 3 个">

前面写 3 个食堂，后面写 4 个，哪个对只有你知道。没有出处的数字、说得太满的结论、没有内容的空话，也会这样问。

定不下来，就先问它。写一句“帮我核对一下”，它翻着你的论文告诉你前后对不对得上；要上网才知道的，它直说查不了，不编。最后选哪个，还是你定。都不合适，就自己写。

### 四、哪几句不满意，拖着选中再改

<img src="docs/readme/again.png" alt="拖着选中三句，写“再短一点”，只有这三句在变，不喜欢可以全部退回">

像平时选字一样，拖过几句，或者一整段。写“再短一点”，或者什么都不写，直接润色。它只动选中的这几句，一句还是一句，不合并，也不调换。改得不好，一下全退回去。

### 五、学校的要求，一条一条对

<img src="docs/readme/rules.png" alt="学校的要求分成没满足、要核对、已满足三类，没满足的列出是哪一句">

没满足的，指给你看是哪一句，点一下就过去。程序查不了的，写清楚要你去核对什么，也可以先让 AI 对着全文看一眼。

### 六、存成新的 Word，排版照旧

<img src="docs/readme/word.png" alt="左边是原稿，右边是润色后的 Word：标题、三线表、公式和图都在原处">

原文件不动，旁边多出一份 `开题报告_润色.docx`。

一个 `.docx` 拆开，其实是一包小文件。图里这篇有 20 个，改完以后 19 个一个字节都没变；剩下的那个存着正文，变的也只有字。

## 还能这样用

- **只改几句**。开始前勾上“只改几句，我自己点”，再点中或拖过要改的句子，别的一概不碰。
- **问为什么**。点开一句，问“为什么这么改”，它只回答，不动你的字。
- **随时反悔**。每一句都能改回原句，或者退回上一版，也能自己写。
- **边改边看整篇**。右边就是改完的样子，能一键复制。
- **去掉 AI 腔**。在要求里写上这么一句，像 AI 写的句子会改得顺畅自然，空话会来问你具体的内容。哪些算 AI 爱用的词，不是凭感觉，是拿 2700 篇真人摘要和 8100 篇 AI 摘要数出来的。
- **留一份修改记录**。什么时候、谁改的、改前改后各是什么，存成 Excel 表。
- **一篇论文一个项目**。改到一半关掉，下次接着改；删错了，回收站里找得回来。

<details>
<summary>看看首页</summary>
<br>
<img src="docs/readme/home.png" alt="首页：选文档或粘一段文字，写要求，选模型；下面是全部论文">
</details>

## 安装

需要 Node.js 18 或以上，不用装别的依赖。Claude Code、Codex、DeepSeek Harness 一次装好。

**让 AI 帮你装**，把这句话发给它：

```text
把 https://github.com/WangZH18/trueink 下载到我电脑上，照 README 的“安装”帮我装好。先问我数据放哪个文件夹。
```

**自己装**，下载后在文件夹里运行：

```bash
node install.mjs
```

装好以后，新开一个对话：

| 工具 | 怎么叫出来 | 第一次会问你什么 |
|---|---|---|
| Claude Code | 说“润色这篇论文”，或打 `/trueink` | 能不能运行这条命令，点同意 |
| Codex | 说“润色这篇论文”，或打 `$trueink` 选弹出来的那个 | 能不能在沙箱外运行，点同意 |
| DeepSeek Harness | 说“润色这篇论文”，或打 `/trueink` 选弹出来的那个 | 能不能用 `danger-full-access` 运行这一条，点同意 |

要在沙箱外运行，是因为它得在你电脑上开一个网页，再把论文存进你选的文件夹。

不想开对话，就直接打开首页：

```bash
node trueink.mjs
```

<details>
<summary>装到了哪里，怎么更新、卸载、换地方</summary>

- **装到哪里**：Claude Code 在 `~/.claude/skills/trueink`；Codex 和 DeepSeek Harness 共用 `~/.agents/skills/trueink-polish-paper`。名字里带 `polish-paper`，是因为新版 Codex 只给 AI 看技能的名字，不写清楚它不会自动用。
- **更新**：下载新的盖上去，再运行一次 `node install.mjs`。
- **卸载**：`node install.mjs remove`，论文和修改记录不会删。
- **数据放哪**：第一次打开会让你选；让 AI 帮你装的，它会问你。不挑就用默认的 `.trueink`（Windows 是 `C:\Users\你的名字\.trueink`）。
- **换地方**：首页最下面写着数据在哪，能直接打开，也能换。以前的论文会一起复制过去。

</details>

## 能改哪些文件

| 文件 | 存出来是什么 |
|---|---|
| Word `.docx` | 新的 `.docx`，排版不动 |
| Markdown `.md`、纯文本 `.txt` | 同样的格式，标题、公式、代码、链接都不动 |

老 Word `.doc` 和 WPS `.wps`，先用 Word 或 WPS 另存为 `.docx`。只改一小段，就在首页点“粘一段文字”。Google 文档、腾讯文档、飞书，先下载成 Word。

<details>
<summary>先拿自己的论文试试，看排版会不会乱</summary>

```bash
node test/gates.mjs "你的论文.docx"
node test/formats.mjs "你的论文.md"    # .md 和 .txt 用这个
```

它把每一句都改一下，再检查排版、表格、图片、公式、脚注有没有被碰到。不会改你的文件。

</details>

## 用哪个模型，论文会发给谁

默认就用你对话里的那个 AI，什么都不用配。页面上写着是哪个模型改的。

论文、修改记录和密钥都存在你自己的电脑上。改的时候，句子只发给你选的那一家模型，不经过我们。

<details>
<summary>想让润色单独用一个模型</summary>

比如对话用 DeepSeek，润色用 Claude。在首页“润色用”里选一次就记住。

| 选哪个 | 要准备什么 |
|---|---|
| 和对话用的一样 | 什么都不用（默认）。用 DeepSeek Harness 时，对话里改不用填；从首页改要填一次 DeepSeek 密钥，它自己存的那份别的程序读不到 |
| Claude | 电脑上装好并登录 Claude Code |
| GPT（Codex） | 电脑上装好并登录 Codex |
| Claude（密钥）、DeepSeek、GPT（密钥） | 填一次密钥。接口地址已经填好官方的，用中转的可以换成自己的；型号点一下能选常用的，也能直接打字 |
| 其他模型 | 填接口地址、密钥、型号。Kimi、通义、智谱、本机的 Ollama 等兼容 OpenAI 的都行 |

存之前会让它真的回答一句，答不上来就告诉你为什么，不会存。密钥只存在你电脑上的 `settings.json` 里。

</details>

## 现在还做不到的

- **PDF 和 LaTeX 改不了**。只收 Word、`.md` 和 `.txt`。
- **不会上网查**。文献里有没有人做过、数据是哪来的，它查不了，会直说，再告诉你去哪里查。论文超过 6 万字的，让它核对时一次也看不全。
- **第一遍不省 token**。整篇润色得先把全文读一遍；从首页开始的，还要分批带着上下文读，发出去的字比全文多几倍。省的是后面：3 万多字的论文，再改一句，大约只发出 800 个字，不用整篇重来。
- **排版要你自己调**。学校要求宋体小四、1.5 倍行距，它会提醒你核对，但不会替你改，要在 Word 里自己设。
- **只改正文**。题目、各级标题、表格、图表名、参考文献和文本框里的字都不动。
- **测不了 AI 率，也不保证能降多少**。它只能把像 AI 写的句子改得顺畅自然，数字以学校的平台为准。
- **交之前自己再读一遍**。它会查数字、语气、否定词有没有被改掉，但不是每一种意思变化都查得出来。

接下来做什么，见 [ROADMAP.md](ROADMAP.md)。想一起改代码，先读 [AGENTS.md](AGENTS.md)。

## 致谢

“skill 打开本机页面”的做法、在电脑上找 Claude 和 Codex 的办法，来自 [Vibe Learning](https://github.com/Tasihi89/vibe-learning)（MIT）。

去 AI 腔的写法参考了 [aigc-reduce](https://github.com/xiaofenggan01/aigc-reduce)、[说人话](https://github.com/MrGeDiao/shuorenhua)、[humanizer](https://github.com/blader/humanizer)、[Humanizer-zh](https://github.com/op7418/Humanizer-zh)（都是 MIT）。AI 常用词是用 [NLPCC 2025 Task 1](https://github.com/NLP2CT/NLPCC-2025-Task1) 公开的真人和 AI 摘要数出来的，英文的来自 [llm-excess-vocab](https://github.com/berenslab/llm-excess-vocab)（MIT）。

[MIT 协议](LICENSE)
