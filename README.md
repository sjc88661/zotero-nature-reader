# Zotero Nature Reader

**在 Zotero 读懂论文，把思考留在 Obsidian。**

全文逐段中英对照、图表并排精读、多智能体文献问答与原生标注，自动归档到“一篇文献一篇笔记”。

[已发布的安装包](https://github.com/sjc88661/zotero-nature-reader/releases/latest) · [安装指南](docs/INSTALL.md) · [交互演示](#交互演示与宣传素材) · [更新记录](CHANGELOG.md) · [English](README_EN.md)

![全文双语阅读与阅读助手](media/screenshots/01-overview.png)

## 选择智能体

点击侧栏输入框下方的智能体名称，或打开 **排版 → 智能体**，即可选择 DeepSeek Harness、Codex、Claude Code、Gemini CLI、Pi Agent、OpenAI 兼容接口或本机 Ollama。切换只影响新任务，已完成的译文可以继续阅读。新回答在侧栏和 Obsidian 中会标明来源。

可以保留 DSH 配套端。没有 DSH 时，安装 Python 依赖后在源码目录运行 `npm run bridge` 即可使用其他六种选项。运行 `npm run agents` 检查配置或设置模型。[各智能体的准备步骤和数据范围](docs/AGENTS-SETUP.md)

## 只看中文译文

侧栏和正文顶部都有「纯译文」按钮。有了第一段译文就能切换，原图、表格和中文图注会保留。点击「双语精读」可以回到中英对照。插件会按文献记住阅读模式，切换时尽量保留当前段落。

纯译文直接使用本机已有的译文和排版，离线也能阅读。切换不调用模型，原 PDF、标注和 Obsidian 笔记保持不变。原图内的文字仍与 PDF 一致。

## 侧栏与智能排版

**侧栏更紧凑。** 只显示一次标题和进度，点击标题可看全文。顶部的「笔记」直接打开 Obsidian，「排版」集中放置重排和连接设置，给问答留出更多空间。

**纯译文排版。** 合并能核对上题名的多行标题，按中文句末给长段留出停顿。自动识别部分框内摘要和侧转表格。点表格可以放大，展开「表格数据」可查看译文。重复刊头和各页附注可在文末展开。

**多栏论文更好读。** 本地先检查页眉页脚、双栏或三栏的阅读顺序和表格区域。全文翻译完成后，智能重排可继续检查标题、断段和图注位置。已有译文可从「排版 → 智能重排」手动处理，打开旧文献不会自动发起重排。

**模型用量由你控制。** 新翻译默认开启自动重排。它会把段落编号、页码、位置、字体特征和中英文短片段分批交给所选智能体，额外消耗额度。可在开始精读前关闭「排版 → 翻译后自动重排」。已有方案可以随时切回原排版，切换不调用模型，也不改动原 PDF、译文或批注。

![排版菜单和双语正文对照](media/screenshots/06-reflow.png)

## 可以做什么

- **中英对照全文**：英文在上、中文在下，保留图表和来源定位；支持纸宽、字体和主题设置。
- **图表独立阅读**：左图右文、独立滚动、拖动调宽、缩放；窗口内即可提问并查看回答。
- **有来源的精读**：阅读指南、分类重点、图表阅读提示，沿用已有内容。
- **直接标注**：双语选段高亮与批注保存为 Zotero 原生标注，支持编辑、删除、撤销。
- **中文定位更清楚**：中文保留精确选区，PDF 按对应英文句子高亮；保存前预览范围，无法可靠匹配时保存定位批注。
- **自动归档**：全文、指南、图解、讨论及标注写入同一篇 Obsidian 文献笔记；Obsidian 关闭时也能保存。
- **中断恢复**：独立文献会话、稳定记录 ID、增量保存、本地队列和重试。

![图表精读](media/screenshots/02-figure.png)
![窗口内对话](media/screenshots/03-chat.png)

## 安装概览

当前源码包含阅读插件 **0.2.19**、精读后台 **0.2.19** 和归档桥 **0.3.8**。阅读插件清单支持 Zotero 10–11，实际验证于 Zotero 10。

1. 准备 Zotero、Obsidian 笔记库、Node.js 22.19+、Python 3.11+。将源码放到固定目录，在 Windows 运行 `npm run build`，在 macOS 运行 `npm run build:portable`。
2. 在 Zotero 安装 `dist/` 下两个 XPI，在 **工具 → Obsidian 文献笔记** 选择自己的库目录。
3. 按[安装指南](docs/INSTALL.md)安装 Python 依赖，在 **独立后台** 和 **DSH 配套端** 中选一种。如果使用 DSH，另需准备外部 Nature 技能和默认模型。
4. 在 Zotero 打开文本型 PDF，选择智能体，点击 **开始精读**。

升级时请保留已有 `work/`、`.venv/`、本机配置和笔记。更新阅读插件、归档桥和正在使用的后台，详见[升级步骤](docs/INSTALL.md#升级到-0219)。无需安装 Obsidian 插件。

## 交互演示与宣传素材

```powershell
node demo/server.mjs
```

打开终端输出的本机地址，点击「排版对比」体验两种排版，也可以试用双语视图、图表窗口、选段工具条和提问。演示使用本项目原创的虚构文献与示例数值，回答预先编写，不连接模型、Zotero 或真实笔记库。

![阅读指南](media/screenshots/04-guide.png)
![Markdown 归档预览](media/screenshots/05-note.png)

截图采用 1920×1080；`media/` 还包含视频分镜和口播稿。宣传时请保留“演示文献 / 示例数据”的说明。正式使用中的回答由配置的模型实时生成。

## 开发

```powershell
npm test
npm run test:bridge
npm run test:service
npm run test:ui
npm run build
```

`test:service` 在本机启动模拟服务，`test:ui` 需要 Chrome 和 Playwright（可用 `PLAYWRIGHT_PATH` 指定模块路径）。Windows 构建使用 PowerShell 和 Node.js。装有 Node.js 和 `python3` 的环境也可运行 `npm run build:portable`，两种构建都将两个 XPI 写入 `dist/`。精读后台需单独启动，Python 依赖见 `backend/requirements.txt`。

| 目录 | 内容 |
|---|---|
| `addon/` | Zotero 阅读界面、选段与标注、智能体选择 |
| `backend/` | 独立或 DSH 配套服务、PDF 提取、来源映射与生成状态 |
| `bridge/` | Obsidian 统一归档插件与 Awesome GPT 适配器 |
| `demo/` | 可公开运行的虚构文献演示 |
| `media/` | 宣传截图、分镜与口播 |

## 使用限制

文本型 PDF 和典型双栏论文优先；扫描件需先完成 OCR，复杂公式保留原图。坐标不可靠时回退到页级定位。全文与图表解释仍需结合原文核查。当前采用手动安装更新，清单中的回环 HTTPS 更新地址没有部署在线更新服务。

代码、原创演示内容及宣传素材采用 [MIT](LICENSE)。外部技能及 Python、Zotero、Harness 等组件遵循各自许可，见 [第三方说明](THIRD_PARTY.md)。
