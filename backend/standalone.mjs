import { startStandalone } from './plugin.mjs';
import { access, constants } from 'node:fs/promises';

try {
  const python = process.env.ZNR_PYTHON || undefined;
  if (!python) {
    const executable = process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python';
    await access(new URL('../.venv/' + executable, import.meta.url), constants.X_OK)
      .catch(() => { throw new Error('请先按 docs/INSTALL.md 配置 Python，或设置 ZNR_PYTHON 指向已安装依赖的 Python。'); });
  }
  const host = await startStandalone({python});
  console.log('Nature 精读独立服务已启动。请在 Zotero 侧栏选择智能体。保持此窗口打开，按 Ctrl+C 正常退出。');
  const stop = async () => { await host.close(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
