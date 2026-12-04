import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { closeElectronApp, expect, test, waitForReadyPage } from '../../playwright';
import {
  buildCommonLocators,
  closeAllTabs,
  configureStdioServer,
  createCollection,
  createRequest,
  openRequest,
  selectRequestPaneTab
} from '../../pages';

// A server that writes its process id and the NOTES_TOKEN it received to stderr, which the Logs tab shows.
const SERVER_SCRIPT = path.resolve(__dirname, '../../../packages/bruno-requests/src/mcp/test-support/stdio-server.ts');

const SAVE = process.platform === 'darwin' ? 'Meta+s' : 'Control+s';

const stdioServer = {
  command: process.execPath,
  args: [SERVER_SCRIPT, '--print-env', 'NOTES_TOKEN'],
  env: { NOTES_TOKEN: 'abc123' }
};

const isRunning = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const serverOutput = async (page: Page) => {
  const { mcp } = buildCommonLocators(page);
  await mcp.tab('logs').click();
  return mcp.logEntries().innerText();
};

const serverPids = async (page: Page) => [...(await serverOutput(page)).matchAll(/pid=(\d+)/g)].map((match) => Number(match[1]));

const createStdioRequest = async (page: Page, collection: string, directory: string) => {
  await createCollection(page, collection, directory);
  await createRequest(page, 'Local server', collection, { requestType: 'mcp' });
  await openRequest(page, collection, 'Local server', { persist: true });
  await configureStdioServer(page, stdioServer);
};

const approveAndConnect = async (page: Page) => {
  const { mcp } = buildCommonLocators(page);
  await mcp.connectButton().click();
  await mcp.approveButton().click();
  await expect(mcp.connectButton()).toHaveText('Disconnect');
};

test.describe('MCP requests over stdio', () => {
  test('runs a server only after approval, and stops it on disconnect', async ({ page, createTmpDir }) => {
    test.slow();
    const { mcp } = buildCommonLocators(page);
    const directory = await createTmpDir('mcp-stdio');
    await createStdioRequest(page, 'mcp-stdio', directory);

    await test.step('Save the command, arguments, environment and working directory', async () => {
      await selectRequestPaneTab(page, 'Working directory');
      await mcp.cwdEditor().click();
      await page.keyboard.insertText('.');
      await page.keyboard.press(SAVE);
      await expect(page.getByTestId('save-request-button')).toBeDisabled();

      const file = await readFile(path.join(directory, 'mcp-stdio', 'Local server.yml'), 'utf8');
      expect(file).toContain('transport: stdio');
      expect(file).toContain('--print-env');
      expect(file).toContain('name: NOTES_TOKEN');
      expect(file).toContain('cwd: .');
      // Saving must not approve anything.
      expect(file).not.toContain('approv');
    });

    await test.step('See what would run, with secrets hidden, and decline', async () => {
      await mcp.connectButton().click();

      await expect(mcp.approval()).toContainText(process.execPath);
      await expect(mcp.approval()).toContainText(SERVER_SCRIPT);
      await expect(mcp.approval()).toContainText('NOTES_TOKEN');
      await expect(mcp.approval()).not.toContainText('abc123');
      await expect(mcp.approval()).toContainText('Approval covers this command, not the contents of the files it runs.');
      await expect(mcp.approval()).toContainText('Approve only if you trust this collection.');

      await mcp.cancelApprovalButton().click();
      await expect(mcp.approval()).toBeHidden();
      await expect(mcp.connectButton()).toHaveText('Connect');
      expect(await serverOutput(page)).not.toContain('pid=');
    });

    let pids: number[] = [];
    await test.step('Approve, connect and call a tool', async () => {
      await approveAndConnect(page);
      await mcp.tab('response').click();
      await expect(mcp.serverInfo()).toContainText('Connected to legacy-test 1.0.0');

      await selectRequestPaneTab(page, 'Calls');
      await mcp.tool('echo').click();
      await mcp.field('text').fill('hello over stdio');
      await mcp.sendButton().click();
      await expect(mcp.result()).toContainText('hello over stdio');

      expect(await serverOutput(page)).toContain('env=[abc123]');
      pids = await serverPids(page);
      expect(pids.length).toBeGreaterThan(0);
    });

    await test.step('Disconnect, which ends every process it started', async () => {
      await mcp.connectButton().click();

      await expect.poll(() => pids.filter(isRunning)).toEqual([]);
    });

    await test.step('Connect again without being asked', async () => {
      await mcp.connectButton().click();

      await expect(mcp.connectButton()).toHaveText('Disconnect');
      await expect(mcp.approval()).toBeHidden();
      await mcp.connectButton().click();
    });

    await test.step('Be asked again once an argument changes', async () => {
      await selectRequestPaneTab(page, 'Arguments');
      await mcp.addArgumentButton().click();
      await mcp.argumentEditor(3).click();
      await page.keyboard.insertText('--noise');
      await mcp.connectButton().click();

      await expect(mcp.approval()).toContainText('--noise');
      await mcp.cancelApprovalButton().click();
    });

    await closeAllTabs(page);
  });

  test('stops the server when Bruno quits', async ({ launchElectronApp, createTmpDir }) => {
    test.slow();
    const app = await launchElectronApp({ userDataPath: path.join(await createTmpDir('mcp-quit-userdata'), 'userdata') });
    let pids: number[] = [];

    try {
      const page = await waitForReadyPage(app);
      await createStdioRequest(page, 'mcp-quit', await createTmpDir('mcp-quit'));
      await approveAndConnect(page);
      pids = await serverPids(page);
      expect(pids.some(isRunning)).toBe(true);
    } finally {
      await closeElectronApp(app);
    }

    await expect.poll(() => pids.filter(isRunning)).toEqual([]);
  });
});
