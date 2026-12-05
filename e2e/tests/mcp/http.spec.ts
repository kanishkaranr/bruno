import path from 'node:path';
import { closeElectronApp, expect, test, waitForReadyPage } from '../../playwright';
import {
  buildCommonLocators,
  cloneItem,
  closeAllTabs,
  connectMcpServerAt,
  createCollection,
  createRequest,
  openRequest,
  selectRequestPaneTab
} from '../../pages';
import { McpTestServer, startMcpServer } from '../../servers';

const SAVE = process.platform === 'darwin' ? 'Meta+s' : 'Control+s';
const SEND = process.platform === 'darwin' ? 'Meta+Enter' : 'Control+Enter';

test.describe('MCP requests over HTTP', () => {
  let server: McpTestServer;

  test.beforeEach(async () => {
    server = await startMcpServer();
  });

  test.afterEach(async () => {
    await server.close();
  });

  test('creates a server request, connects, disconnects and reopens without connecting', async ({ page, createTmpDir }) => {
    const { mcp } = buildCommonLocators(page);

    await createCollection(page, 'mcp-collection', await createTmpDir('mcp'));
    await createRequest(page, 'Notes server', 'mcp-collection', { requestType: 'mcp' });
    await openRequest(page, 'mcp-collection', 'Notes server', { persist: true });

    await test.step('Enter the address and connect', async () => {
      await connectMcpServerAt(page, server.url);

      await expect(mcp.serverInfo()).toContainText('Connected to legacy-test 1.0.0');
      await expect(mcp.connectedStrip()).toBeVisible();
    });

    await test.step('Disconnect', async () => {
      await mcp.connectButton().click();

      await expect(mcp.connectButton()).toHaveText('Connect');
      await expect(mcp.connectedStrip()).toBeHidden();
    });

    await test.step('Save, reopen, and stay disconnected', async () => {
      await mcp.addressEditor().click();
      await page.keyboard.press(SAVE);
      await closeAllTabs(page);
      const requestsBefore = server.methods.length;

      await openRequest(page, 'mcp-collection', 'Notes server');

      await expect(mcp.addressEditor()).toContainText(server.url);
      await expect(mcp.connectButton()).toHaveText('Connect');
      await expect(mcp.responsePane()).toContainText('Connect to see what the server offers.');
      expect(server.methods).toHaveLength(requestsBefore);
    });

    await closeAllTabs(page);
  });

  test('opens every tab, and renames and deletes a saved call', async ({ page, createTmpDir }) => {
    const { mcp } = buildCommonLocators(page);

    await createCollection(page, 'mcp-tabs', await createTmpDir('mcp-tabs'));
    await createRequest(page, 'Tabs server', 'mcp-tabs', { requestType: 'mcp' });
    await openRequest(page, 'mcp-tabs', 'Tabs server', { persist: true });
    await connectMcpServerAt(page, server.url);

    await test.step('Rename and delete a saved call', async () => {
      await mcp.tool('echo').click();
      await mcp.saveCallButton().click();
      await mcp.callTitleInput().fill('first');
      await mcp.callTitleInput().press('Enter');
      await mcp.savedCall('first').hover();
      await mcp.renameCallButton().click();
      await mcp.callTitleInput().fill('second');
      await mcp.callTitleInput().press('Enter');
      await expect(mcp.savedCall('second')).toBeVisible();

      await mcp.savedCall('second').hover();
      await mcp.deleteCallButton().click();
      await expect(mcp.savedCall('second')).toBeHidden();
      await expect(mcp.sendButton()).toBeHidden();
    });

    await test.step('Open each request and response tab', async () => {
      await selectRequestPaneTab(page, 'Headers');
      await expect(page.getByTestId('request-pane').getByText('Bulk Edit')).toBeVisible();
      await selectRequestPaneTab(page, 'Auth');
      await expect(page.getByTestId('auth-mode-label')).toContainText('Inherit');
      await selectRequestPaneTab(page, 'Vars');
      await expect(page.getByTestId('request-pane').getByRole('table')).toBeVisible();
      await selectRequestPaneTab(page, 'Settings');
      await expect(mcp.timeoutInput()).toHaveValue('30000');
      await selectRequestPaneTab(page, 'Docs');
      await selectRequestPaneTab(page, 'Calls');
      await expect(mcp.tool('echo')).toBeVisible();

      await mcp.tab('logs').click();
      await expect(mcp.logs()).toBeVisible();
      await mcp.tab('response').click();
      await expect(mcp.serverInfo()).toBeVisible();
    });

    await test.step('Clone the request with its address and saved calls', async () => {
      await mcp.tool('echo').click();
      await mcp.saveCallButton().click();
      await mcp.callTitleInput().fill('kept');
      await mcp.callTitleInput().press('Enter');
      await mcp.field('text').click();
      await page.keyboard.press(SAVE);
      await expect(page.getByTestId('save-request-button')).toBeDisabled();

      await cloneItem(page, 'Tabs server');
      await openRequest(page, 'mcp-tabs', 'Tabs server copy', { persist: true });

      await expect(mcp.addressEditor()).toContainText(server.url);
      await expect(mcp.savedCall('kept')).toBeVisible();
      await expect(mcp.connectButton()).toHaveText('Connect');
    });

    await closeAllTabs(page);
  });

  test('calls a tool, saves the call and sends it again after a restart', async ({ launchElectronApp, createTmpDir }) => {
    test.slow();
    const userDataPath = path.join(await createTmpDir('mcp-userdata'), 'userdata');
    let app = await launchElectronApp({ userDataPath });

    try {
      let page = await waitForReadyPage(app);
      let { mcp } = buildCommonLocators(page);

      await createCollection(page, 'mcp-calls', await createTmpDir('mcp-calls'));
      await createRequest(page, 'Notes server', 'mcp-calls', { requestType: 'mcp' });
      await openRequest(page, 'mcp-calls', 'Notes server', { persist: true });
      await connectMcpServerAt(page, server.url);

      await test.step('Fill the form of a tool and send it', async () => {
        await mcp.tool('echo').click();
        await mcp.field('text').fill('hello from bruno');
        await mcp.sendButton().click();

        await expect(mcp.result()).toContainText('hello from bruno');
      });

      await test.step('Typed values are still there after looking at another tool', async () => {
        await mcp.tool('fail').click();
        await mcp.sendButton().click();
        await expect(mcp.failedBadge()).toBeVisible();

        await mcp.tool('echo').click();
        await expect(mcp.field('text')).toHaveValue('hello from bruno');
        await expect(mcp.result()).toContainText('hello from bruno');
      });

      await test.step('Be warned about a reply that does not match the output schema', async () => {
        await mcp.tool('count').click();
        await mcp.sendButton().click();

        await expect(mcp.schemaWarning()).toContainText('total must be number');
        await expect(mcp.result()).toContainText('"total": "three"');

        await mcp.tool('echo').click();
        await expect(mcp.schemaWarning()).toBeHidden();
      });

      await test.step('See the protocol messages', async () => {
        await mcp.tab('messages').click();
        await expect(mcp.messages().filter({ hasText: 'tools/call' }).first()).toBeVisible();
        await mcp.tab('response').click();
      });

      await test.step('Save the call and the request', async () => {
        await mcp.saveCallButton().click();
        await mcp.callTitleInput().fill('hello');
        await mcp.callTitleInput().press('Enter');
        await expect(mcp.savedCall('hello')).toBeVisible();
        await expect(mcp.result()).toContainText('hello from bruno');

        await mcp.field('text').click();
        await page.keyboard.press(SAVE);
        await expect(page.getByTestId('save-request-button')).toBeDisabled();
        // The file is read back after saving; the saved call must stay selected.
        await expect(mcp.field('text')).toHaveValue('hello from bruno');
        await expect(mcp.result()).toContainText('hello from bruno');
      });

      await closeElectronApp(app);
      app = await launchElectronApp({ userDataPath });
      page = await waitForReadyPage(app);
      ({ mcp } = buildCommonLocators(page));

      await test.step('Reopen, connect and send the saved call with the shortcut', async () => {
        await openRequest(page, 'mcp-calls', 'Notes server', { persist: true });
        await expect(mcp.savedCall('hello')).toBeVisible();
        await expect(mcp.sendButton()).toBeDisabled();

        await connectMcpServerAt(page);
        await mcp.savedCall('hello').click();
        await expect(mcp.field('text')).toHaveValue('hello from bruno');
        await page.keyboard.press(SEND);

        await expect(mcp.result()).toContainText('hello from bruno');
      });
    } finally {
      await closeElectronApp(app);
    }
  });

  test('reads resources and gets prompts, and keeps their saved calls across a restart', async ({ launchElectronApp, createTmpDir }) => {
    test.slow();
    const userDataPath = path.join(await createTmpDir('mcp-resources-userdata'), 'userdata');
    let app = await launchElectronApp({ userDataPath });

    try {
      let page = await waitForReadyPage(app);
      let { mcp } = buildCommonLocators(page);

      const saveAs = async (title: string) => {
        await mcp.saveCallButton().click();
        await mcp.callTitleInput().fill(title);
        await mcp.callTitleInput().press('Enter');
        await expect(mcp.savedCall(title)).toBeVisible();
      };

      await createCollection(page, 'mcp-resources', await createTmpDir('mcp-resources'));
      await createRequest(page, 'Notes server', 'mcp-resources', { requestType: 'mcp' });
      await openRequest(page, 'mcp-resources', 'Notes server', { persist: true });
      await connectMcpServerAt(page, server.url);

      await test.step('Read a resource', async () => {
        await mcp.resource('notes://one').click();
        await mcp.sendButton().click();

        await expect(mcp.result()).toContainText('contents of notes://one');
        await saveAs('first note');
      });

      await test.step('Fill a resource template and read what it points at', async () => {
        await mcp.resourceTemplate('notes://by-id/{id}').click();
        await mcp.field('id').fill('a b');
        await expect(mcp.expandedUri()).toHaveText('notes://by-id/a%20b');
        await mcp.sendButton().click();

        await expect(mcp.result()).toContainText('contents of notes://by-id/a%20b');
        await saveAs('note by id');
      });

      await test.step('Fill the arguments of a prompt and get it', async () => {
        await mcp.prompt('greet').click();
        await mcp.field('name').fill('Ann');
        await mcp.sendButton().click();

        await expect(mcp.result()).toContainText('Say hello to Ann');
        await saveAs('hello Ann');
        await page.getByTestId('save-request-button').click();
        await expect(page.getByTestId('save-request-button')).toBeDisabled();
      });

      await closeElectronApp(app);
      app = await launchElectronApp({ userDataPath });
      page = await waitForReadyPage(app);
      ({ mcp } = buildCommonLocators(page));

      await test.step('Send the saved calls again', async () => {
        await openRequest(page, 'mcp-resources', 'Notes server', { persist: true });
        await connectMcpServerAt(page);

        await mcp.savedCall('first note').click();
        await mcp.sendButton().click();
        await expect(mcp.result()).toContainText('contents of notes://one');

        await mcp.savedCall('note by id').click();
        await mcp.sendButton().click();
        await expect(mcp.result()).toContainText('contents of notes://by-id/a%20b');

        await mcp.savedCall('hello Ann').click();
        await expect(mcp.field('name')).toHaveValue('Ann');
        await mcp.sendButton().click();
        await expect(mcp.result()).toContainText('Say hello to Ann');
      });
    } finally {
      await closeElectronApp(app);
    }
  });

  test('scrolls a response longer than the window', async ({ page, createTmpDir }) => {
    const { mcp } = buildCommonLocators(page);

    await createCollection(page, 'mcp-scroll', await createTmpDir('mcp-scroll'));
    await createRequest(page, 'Notes server', 'mcp-scroll', { requestType: 'mcp' });
    await openRequest(page, 'mcp-scroll', 'Notes server', { persist: true });
    await connectMcpServerAt(page, server.url);

    await mcp.tool('echo').click();
    await mcp.field('text').fill('word '.repeat(6000));
    await mcp.sendButton().click();
    await expect(mcp.duration()).toBeInViewport();

    await mcp.result().hover();
    await page.mouse.wheel(0, 100000);

    await expect(mcp.duration()).not.toBeInViewport();
    await expect(mcp.tab('response')).toBeInViewport();
    await closeAllTabs(page);
  });

  test('keeps Send in reach while filling a long form', async ({ page, createTmpDir }) => {
    const { mcp } = buildCommonLocators(page);

    await createCollection(page, 'mcp-form', await createTmpDir('mcp-form'));
    await createRequest(page, 'Form server', 'mcp-form', { requestType: 'mcp' });
    await openRequest(page, 'mcp-form', 'Form server', { persist: true });
    await connectMcpServerAt(page, server.url);

    await mcp.tool('survey').click();
    await mcp.field('q30').scrollIntoViewIfNeeded();

    await expect(mcp.field('q30')).toBeInViewport();
    await expect(mcp.sendButton()).toBeInViewport();
    await expect(mcp.saveCallButton()).toBeInViewport();
    await closeAllTabs(page);
  });
});
