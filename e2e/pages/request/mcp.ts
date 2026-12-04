import { Page, expect, test } from '../../playwright';

export const buildMcpLocators = (page: Page) => ({
  addressEditor: () => page.getByTestId('mcp-address').locator('.CodeMirror'),
  connectButton: () => page.getByTestId('mcp-connect'),
  connectedStrip: () => page.getByTestId('mcp-connected-strip'),
  serverInfo: () => page.getByTestId('mcp-server-info'),
  error: () => page.getByTestId('mcp-error'),
  responsePane: () => page.getByTestId('mcp-response-pane'),
  tool: (name: string) => page.getByTestId(`mcp-tool-${name}`),
  savedCall: (title: string) => page.getByTestId('mcp-saved-call').filter({ hasText: title }),
  field: (path: string) => page.getByTestId(`mcp-field-${path}`),
  saveCallButton: () => page.getByTestId('mcp-save-call'),
  renameCallButton: () => page.getByTestId('mcp-call-rename'),
  deleteCallButton: () => page.getByTestId('mcp-call-delete'),
  timeoutInput: () => page.getByTestId('mcp-timeout'),
  logs: () => page.getByText('A stdio server\'s error output appears here.'),
  callTitleInput: () => page.getByTestId('mcp-call-title'),
  sendButton: () => page.getByTestId('mcp-send'),
  result: () => page.getByTestId('mcp-result'),
  failedBadge: () => page.getByTestId('mcp-failed'),
  tab: (name: 'response' | 'messages' | 'logs') => page.getByTestId(`mcp-tab-${name}`),
  messages: () => page.getByTestId('mcp-message')
});

/** Type the server address into the open MCP request and connect to it. */
export const connectMcpServerAt = async (page: Page, url?: string) => {
  await test.step(`Connect the MCP request${url ? ` to ${url}` : ''}`, async () => {
    const mcp = buildMcpLocators(page);
    if (url) {
      await mcp.addressEditor().click();
      await page.keyboard.type(url);
    }
    await mcp.connectButton().click();
    await expect(mcp.connectButton()).toHaveText('Disconnect');
  });
};
