# Zotero Nature Reader

Read papers in English and Chinese, explore figures, and ask questions in Zotero. Discussions, guides and native annotations are archived in one Obsidian note per paper.

[中文](README.md) · [Installation](docs/INSTALL.md) · [Published packages](https://github.com/sjc88661/zotero-nature-reader/releases/latest)

![Compact sidebar and bilingual reading](media/screenshots/01-overview.png)

## Choose an agent

Click the agent name under the question box or open **排版 → 智能体**. Choose DeepSeek Harness (DSH), Codex, Claude Code, Gemini CLI, Pi Agent, an OpenAI-compatible endpoint or local Ollama. Existing jobs stay with the agent that started them. New answers identify their source in Zotero and Obsidian.

Run `npm run agents` for configuration. Use the DSH plugin or run `npm run bridge` for all six alternatives without DSH or external skills. The four CLI adapters use text and captions. API image input is opt-in. The chosen provider receives paper content and may charge for requests. See [agent setup](docs/AGENTS-SETUP.md).

## Read the translation

Select **纯译文** in the sidebar or the reading toolbar to read the saved Chinese text with original figures, tables and translated captions. Select **双语精读** to return to bilingual reading. The plugin remembers each paper’s view. Switching works offline, uses no model quota and leaves annotations and archived notes intact. Update both the reader and the reader service for improved paragraph grouping and validation.

## Sidebar and layout

The sidebar shows the paper title and progress once. Click the title to expand it. Open **排版** for layout and connection settings, or **笔记** to jump to the note.

Local layout checks handle page margins, two- and three-column text and table regions. After translation, the selected agent can check reading order, headings, paragraph breaks and caption placement. Opening a previously translated paper leaves it alone. Use **排版 → 智能重排** to review its layout.

**Automatic reflow is on by default for new translations.** To avoid the extra model usage, switch off **排版 → 翻译后自动重排** before starting. Reflow sends block IDs, page numbers, positions, font information and short bilingual excerpts in batches. It excludes the PDF, images, annotations and chat history. Switching between saved layouts is local and preserves the PDF, translations and annotations.

![Reflow controls](media/screenshots/06-reflow.png)

## Installation and upgrades

This source tree contains reader **0.2.19**, reader service **0.2.19** and archival bridge **0.3.8**. Use Python 3.11+ and Node.js 22.19+. Only DSH mode requires DeepSeek Harness and separately installed Nature skills. The manifest allows Zotero 10 and 11. The project has been tested with Zotero 10.

1. Keep the source in a fixed location. On Windows, run `npm run build` or download matching XPIs when available in Releases.
2. Install both XPIs into Zotero and select the Obsidian vault in the bridge settings. No Obsidian plugin is required.
3. Follow the [setup guide](docs/INSTALL.md) for Python and your choice of service. When upgrading to 0.2.19, preserve `work/`, `.venv/`, plugin data and notes. Merge the updated files, update both XPIs and restart the service once existing tasks finish. For DSH on Windows, rerun `scripts/install-harness.ps1` and fully reopen Harness.

## Development

```sh
npm test
npm run test:bridge
npm run test:service
npm run test:ui
npm run build:portable
npm run demo
```

The UI tests require Chrome and Playwright. Set `PLAYWRIGHT_PATH` to the module path if needed. The portable build uses Node.js and `python3` to write both XPIs to `dist/`. The interactive demo uses fictional material and prewritten responses. Select **排版对比** to try layout switching without model calls or access to a real library.

Project code and original demo materials are covered by the [MIT license](LICENSE). See [THIRD_PARTY.md](THIRD_PARTY.md) for external dependencies and skills.
