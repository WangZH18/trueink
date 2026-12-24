# 给在这里写代码的 AI

用户只是想装上用，不是来改代码的：照 `README.md` 的“安装”做，先问他数据放哪个文件夹，再运行 `node install.mjs --data "<文件夹>"`，下面的不用看。

用户说中文，回复也用中文，用大白话。先读 `PROJECT.md` 和 `ROADMAP.md`，只做分给你的那一条线。

## 怎么运转

```
对话里的 AI  →  trueink.mjs open / apply  →  本机服务 127.0.0.1:4188  ⇄  浏览器页面
                                              │              │
                    polish.mjs → models.mjs：用户自己的模型   formats.mjs → docx.mjs 等：在原文件里只替换改过的字
```

| 文件 | 管什么 |
|---|---|
| `SKILL.md` | AI 怎么读要求、怎么改、什么该问用户 |
| `trueink.mjs` | 命令行、本机服务、存取任务（`~/.trueink/<任务号>/`） |
| `formats.mjs` | 认得哪些格式。加格式就在表里加一行 |
| `models.mjs`、`platform.mjs` | 调用用户自己的模型。只有这里碰 AI；`platform.mjs` 在电脑上找 `claude`、`codex` |
| `polish.mjs` | 页面自己改时的提示词（包括去 AI 腔）、分批、断了接着改 |
| `web/home.html` | 首页：新建、选模型、全部论文、回收站 |
| `docx.mjs` | 读写 Word。只替换文字，别的字节原样留着 |
| `doc.mjs` | 老 Word 和 WPS：请电脑上的 Word、WPS 或 LibreOffice 转成 `.docx` |
| `source.mjs` | LaTeX、Markdown、纯文本共用：记位置、只换字、改完再读一遍核对、GBK 编码 |
| `tex.mjs`、`md.mjs`、`txt.mjs` | 各格式怎么认出正文。不认得的一律留在原处不改 |
| `pdf.mjs` | 只读 PDF，存成修改对照表 |
| `sheet.mjs` | 存成 Excel 表，修改记录用 |
| `test/formats.mjs`、`test/samples/` | 上面这些格式的过关测试和样例 |
| `web/app.js`、`web/index.html` | 页面。网页版 demo 和本机版共用，本机版有 `window.TRUEINK` |
| `web/aiwords.js` | AI 常用词：怎么认、怎么改、比真人多几倍。加词先数一遍 |
| `place.mjs` | 数据放在哪：第一次选、换地方、弹出选文件夹的窗口 |
| `web/check.js` | 判断意思有没有变、哪些句子像 AI 写的，页面和命令行共用 |
| `web/word.js`、`web/example.js` | 改动对比；网页版 demo 的例子和导出 |
| `test/gates.mjs` | 过关测试，按顺序，一关不过就停 |
| `test/ai.mjs` | 去 AI 腔：哪些句子像 AI 写的，提示词说清楚没有 |
| `test/rules.mjs` | 学校的要求：没满足、要核对、已满足分得对不对 |
| `test/flow.mjs` | 从打开到存成 Word 走一遍 |
| `test/desk.mjs` | 工作台：建项目、换模型、接着改、回收站。用假模型，不花额度 |

## 规矩

1. **一项一项来。**先写测试，确认现在过不了；再写代码；`npm test` 全过，才算做完；用户用真论文确认了，才做下一项。
2. **不重新生成 Word。**任何功能都在原来的 XML 上改，不许把文档读成文字再拼一份新的。
3. **不重新生成全文。**只送、只换要改的句子。
4. **用户的要求优先**，学校的要求其次。有冲突说一次，然后照用户说的做。
5. **页面要干净。**白底黑字，只有一种红色，只标要用户决定的地方。不加操作说明类的文字。想加东西，先想能不能不加。
6. 不加第三方依赖；真要加，先问。
7. 测试用的文档只放编的内容，不放任何人的真论文。
8. 提交说明、代码、文档里不写 AI 署名。推送前问用户。
9. 密钥只存在 `settings.json`，不发给页面，不写进日志。
10. `SKILL.md` 的“怎么改”和 `polish.mjs` 的提示词是同一套规矩，改一处就改另一处。
