# 智能体设置

在论文侧栏点击输入框下方的名称，或打开「排版 → 智能体」。未配置的选项会置灰。展开「如何启用其他智能体」可查原因。

## 先选择一种启动方式

- 已有 DSH 用户更新后台并重启 DSH 即可。初次仍选中 DSH，其他选项也能在这个后台运行。
- 独立运行时，先按[安装指南](INSTALL.md)安装两个 Zotero 插件和 Python 依赖。在同一个固定源码目录打开终端，运行 `npm run bridge`，保持窗口打开。独立模式无需安装 DSH 或外部 Nature 技能。首次使用请在侧栏明确选择所需智能体。停止服务前等任务完成，再按 Ctrl+C。

两种方式共用同一个本机连接文件和该源码目录里的 `work/` 缓存。同一配置只允许一个后台工作。使用其他源码副本会读到不同缓存。换启动方式前，请先退出当前后台。

## 配置模型

在源码目录运行 `npm run agents`，输入选项序号，按提示完成设置。回车退出，输入 `y` 才会写入。仅检查可运行 `npm run agents -- --check`。向导检测可执行文件和配置，不会登录、联网或试用模型。安装新 CLI、更新配置或环境变量之后，请重启当前后台。

| 选项 | 准备工作 | 图表解读 |
|---|---|---|
| DeepSeek Harness | 使用已配置的 DSH 默认模型、会话和外部 Nature 技能 | 取决于模型和附件服务 |
| Codex | 登录 Codex CLI，需要支持临时线程和 isolatedDynamicTools 的 app-server | 图注与正文 |
| Claude Code | 安装并登录支持 [安全模式](https://code.claude.com/docs/en/cli-reference) 的近期 CLI | 图注与正文 |
| Gemini CLI | 安装支持[工具策略](https://geminicli.com/docs/reference/policy-engine/)的版本，给后台进程设置 GEMINI_API_KEY。此适配器使用临时配置目录 | 图注与正文 |
| Pi Agent | 安装并配置 pi 的模型和登录，使用支持 --no-tools、--no-mcp 和 --no-context-files 的版本。可指定 provider/model | 图注与正文 |
| OpenAI 兼容接口 | 使用 [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) 格式。填写服务根地址、模型名和密钥环境变量名 | 明确开启图片输入后可发送原图 |
| 本机 Ollama | 先启动服务并下载模型，填写 `ollama list` 中的名称。仅支持本机[对话接口](https://docs.ollama.com/api/chat)和本地模型 | 明确开启图片输入后可发送原图 |

CLI 从后台的 PATH 和常用安装目录查找。未找到时，可在向导里指定可执行文件绝对路径。CLI 运行时会限制工具使用，建议使用近期版本。若登录、模型权限或接口版本不匹配，请检查对应程序，插件不会改投其他智能体。

## 本机配置文件

默认位于用户主目录下的 `.dsh/zotero-nature/agents.json`。若设置了 `DSH_HOME`，则使用该目录下的 `zotero-nature/agents.json`，Zotero 和启动服务的进程应指向同一套配置。独立运行只借用这个目录名。下面是手写示例，保留你需要的条目，把占位模型名换成实际值。

```json
{
  "pi": { "model": "provider/model" },
  "openai": {
    "baseUrl": "https://api.openai.com/v1",
    "model": "your-model",
    "apiKeyEnv": "OPENAI_API_KEY",
    "vision": false
  },
  "ollama": {
    "baseUrl": "http://127.0.0.1:11434",
    "model": "your-local-model",
    "vision": false
  }
}
```

- 只填环境变量名。密钥放入启动后台的进程环境，勿写入配置文件、笔记、源码或服务地址。在终端设置的变量可能不会被图形界面启动的 DSH 读取。需要时可在已配置变量的终端启动独立后台。
- 自定义远程 OpenAI 兼容服务须使用 HTTPS，保留服务需要的路径前缀，并指定单独的环境变量名，例如 `MY_READER_API_KEY`。不会把默认 OpenAI 密钥交给其他站点。本地回环服务可省略密钥。
- Ollama 每次先检查模型信息，拒绝标记为云端的模型。若需要严格离线，可按 [Ollama 说明](https://docs.ollama.com/faq) 在服务端关闭云功能。

## 数据会发到哪里

所选服务会收到任务所需的论文内容。翻译按批发送原文，指南和问答可能使用全文。智能重排只使用中英文片段、编号和版面信息。使用云服务可能产生费用。新翻译默认自动重排，可在「排版」里关闭。

切换对所有阅读窗口的新任务生效。进行中的精读和随后的自动重排继续使用原智能体。继续未完成的精读时保留已译段落。点其他智能体的重试按钮，会将原问题和选段交给当前选项。

新增的六种选项使用内置阅读提示，等待完整回答后显示。会话期间追问最多附上同一篇文献、同一智能体近三轮问答的节选。切换后不自动转交其他智能体的旧讨论。主动引用其他回答时会发送选中文字。原始 PDF 和本机路径不会作为请求附件上传。开启图片输入后，图表解读和图表问答可能发送原图。
