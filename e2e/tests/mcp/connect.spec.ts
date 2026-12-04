import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, test } from '../../playwright';
import { buildCommonLocators, closeAllTabs, createCollection, createRequest, openRequest } from '../../pages';

const { handleMessage } = require('../../../packages/bruno-requests/src/mcp/test-support/legacy-server');

const startMcpServer = async () => {
  const methods: string[] = [];
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const message = JSON.parse(body);
      methods.push(message.method);
      const reply = handleMessage(message);
      if (!reply) {
        res.writeHead(202).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(reply));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`,
    methods,
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    }
  };
};

test.describe('MCP requests', () => {
  let server: Awaited<ReturnType<typeof startMcpServer>>;

  test.beforeEach(async () => {
    server = await startMcpServer();
  });

  test.afterEach(async ({ page }) => {
    await closeAllTabs(page);
    await server.close();
  });

  test('creates a server request, connects, disconnects and reopens without connecting', async ({ page, createTmpDir }) => {
    const { mcp } = buildCommonLocators(page);

    await createCollection(page, 'mcp-collection', await createTmpDir('mcp'));
    await createRequest(page, 'Notes server', 'mcp-collection', { requestType: 'mcp' });
    await openRequest(page, 'mcp-collection', 'Notes server', { persist: true });

    await test.step('Enter the address and connect', async () => {
      await mcp.addressEditor().click();
      await page.keyboard.type(server.url);
      await mcp.connectButton().click();

      await expect(mcp.serverInfo()).toContainText('Connected to legacy-test 1.0.0');
      await expect(mcp.connectedStrip()).toBeVisible();
      await expect(mcp.connectButton()).toHaveText('Disconnect');
    });

    await test.step('Disconnect', async () => {
      await mcp.connectButton().click();

      await expect(mcp.connectButton()).toHaveText('Connect');
      await expect(mcp.connectedStrip()).toBeHidden();
    });

    await test.step('Save, reopen, and stay disconnected', async () => {
      await mcp.addressEditor().click();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+s' : 'Control+s');
      await closeAllTabs(page);
      const requestsBefore = server.methods.length;

      await openRequest(page, 'mcp-collection', 'Notes server');

      await expect(mcp.addressEditor()).toContainText(server.url);
      await expect(mcp.connectButton()).toHaveText('Connect');
      await expect(mcp.responsePane()).toContainText('Connect to see what the server offers.');
      expect(server.methods).toHaveLength(requestsBefore);
    });
  });
});
