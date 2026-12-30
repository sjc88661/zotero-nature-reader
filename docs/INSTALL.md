# 安装指南

## 1. 准备环境

- Zotero 10（清单也允许 11，未单独验收）。
- 一个现有 Obsidian 库，目录下应存在 `.obsidian`。
- 仅 DSH 方式需要已配置默认模型的 DeepSeek Harness，需提供 agents、agentDefaultModel、agentPresets、sessions、sessionPersistence、llm.stream 和 attachments。
- Node.js 22.19+、Python 3.11+，可在终端运行 `node --version` 与 `python --version`。

## 2. 安装两个 Zotero 插件

将当前源码保存在固定目录，在该目录打开终端。Windows 使用 PowerShell 运行 `npm run build`，macOS 运行 `npm run build:portable`。安装包在 `dist/` 中。若 GitHub Releases 中已有相同版本的安装包，也可直接下载。请使用与安装包配套的源码来启动精读后台。

在 Zotero 的插件管理器中使用“从文件安装插件”，依次选择归档桥 `obsidian-literature-bridge-0.3.8.xpi` 与阅读插件 `zotero-nature-reader-0.2.19.xpi`。

通过 **工具 → Obsidian 文献笔记** 打开管理窗口，选择自己的库目录和笔记文件夹（默认相对文件夹 `文献阅读`）。发布版的库路径为空，必须先配置。

## 3. 配置 Python

源码目录需要保留在固定位置。Windows 用户在该目录打开 PowerShell 后运行以下命令。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/setup-python.ps1
```

脚本仅在本项目的 `.venv` 内安装 PDF 依赖，不需要修改系统 Python 包。

macOS 用户在源码目录执行以下命令。

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
```

## 4. 选择一种后台

**独立运行**。在源码目录运行 `npm run agents` 配置服务，再运行 `npm run bridge`。保持窗口打开，直接转到第 6 节。可使用 Codex、Claude Code、Gemini CLI、Pi Agent、OpenAI 兼容接口与本机 Ollama。详见[智能体设置](AGENTS-SETUP.md)。

**DSH 用户**。保留原有默认模型、会话和独立技能。按以下步骤接入后，同一后台也支持其他六种智能体。

### 准备外部 Nature 技能（仅 DSH）

本项目不随包分发本机的 Nature 技能。请使用你已取得的、具备相应使用授权的技能目录。默认结构：

```text
%USERPROFILE%\.codex\skills\
  nature-reader\SKILL.md
  nature-reader\static\core\principles.md
  nature-reader\static\core\workflow.md
  nature-reader\static\core\output-contract.md
  nature-reader\static\fragments\source\pdf-text.md
  nature-reader\references\grounding-rules.md
  nature-shared\core\terminology-ledger.md
```

其他同目录 `nature-*` 技能可以一并被发现。自定义接入可通过 `backend/plugin.mjs` 的 `apply(ctx, config)` 配置 `skillRoot`、`python`、`workRoot`、`dshHome` 和 `agentPreset`，均是本机路径或配置值，不需要独立 API 密钥。

## 5. 接入 Harness（仅 DSH，Windows 脚本）

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-harness.ps1
```

脚本验证必要文件，备份并只更新自己的标记区块。默认 Desktop profile 位于 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`；其他路径使用 `-ProfilePath` 参数。随后重启 Harness。

需要完整退出 Harness 程序后再打开；只关闭窗口不会加载新版。请先等待正在运行的 Harness 任务结束，完整退出会中断它们。

本机连接文件由配套端自动生成在 `%USERPROFILE%\.dsh\zotero-nature\connection.json`，包含随机端口与凭据，由 Zotero 自动读取。该文件属于运行数据，不应提交到 Git。

## 6. 使用与更新

打开文献 PDF，点击输入框下方的智能体名称进行选择，开始精读。再次打开读取已有结果；问答、图解与标注自动保存。首次生成内容会调用你配置的模型，可能消耗相应额度；演示模式不调用模型。

源码位置改变时重新运行 Harness 接入脚本。`work/` 是正文与生成进度缓存；Zotero 数据目录中的 `nature-reader/` 和 `obsidian-literature-bridge/` 保存定位、映射及归档状态，按自己的备份方案保留。

### 切换为纯译文

有任意一段译文后，在侧栏或正文顶部选择「纯译文」。这个模式保留图表和中文图注，未完成的段落会提示等待翻译。可随时点击「双语精读」查看对照原文。切换无需重新翻译或智能重排。

### 选择排版方式

- 新翻译默认开启「翻译后自动重排」。如只需本地排版，在开始精读前打开侧栏顶部的「排版」，关闭这个开关。
- 每次智能重排都会把段落编号、页码、位置、字体特征与中英文短片段分批交给当前模型，额外消耗额度。重排请求不附带 PDF、图片、批注或聊天记录。
- 已有译文按需点击「排版 → 智能重排」。重排可以中途停止，失败时可重试。生成方案后，切换原排版和智能版不消耗模型额度。
- 方案只影响阅读视图。原文、译文、标注以及 Obsidian 中已归档的正文保持原样。

### 升级到 0.2.19

请同时更新阅读插件、归档桥和正在使用的后台。

1. 备份现有源码目录中的 `work/`、Zotero 数据目录中的插件状态，以及 Obsidian 笔记库。
2. 将新版源码文件合并到原来的固定目录，保留已有 `work/`、`.venv/` 和本地配置。使用 Git 安装的用户可正常拉取更新。
3. 按第 2 节构建或获取安装包，在 Zotero 更新阅读插件至 0.2.19。归档桥更新到 0.3.8。原 Obsidian 库路径继续沿用。
4. 等正在运行的任务完成。独立后台重启 `npm run bridge` 即可。Windows DSH 用户重新运行 `scripts/install-harness.ps1`，完整退出并重新打开 Harness。若 Zotero 提示重启则正常重启。
5. 打开已有文献，插件会在本地升级阅读顺序和续段结构，复用译文、指南和对话。可靠匹配的旧中文整段标注会备份后原位收窄；手动改过的原生标注不会自动移动。

中文高亮在双语页保持精确字符范围，PDF 高亮对应英文句子，不能视为中英逐字对齐。无法可靠匹配时在 PDF 保存定位批注；保存窗口会提示该情况。

常见情况：

- 没有智能重排选项时，请核对阅读插件与配套端版本，并等待全文译完。
- 未连接时请检查独立服务或 DSH 配套端是否已启动。
- 缺少 Nature 文件：按上面的资源列表检查外部技能目录。
- Obsidian 待同步：检查库目录可用、`.obsidian` 存在、笔记管理区标记完整。
- 扫描 PDF 无正文：先完成 OCR；首版不内置 OCR。
- 模型不支持图像：系统会说明仅依据图注与正文；不声称看过图片。
