import { Page, expect, test } from '../../playwright';
import { selectRequestPaneTab } from './pane';

export const buildMcpLocators = (page: Page) => ({
  addressEditor: () => page.getByTestId('mcp-address').locator('.CodeMirror'),
  connectButton: () => page.getByTestId('mcp-connect'),
  connectedStrip: () => page.getByTestId('mcp-connected-strip'),
  serverInfo: () => page.getByTestId('mcp-server-info'),
  error: () => page.getByTestId('mcp-error'),
  responsePane: () => page.getByTestId('mcp-response-pane'),
  tool: (name: string) => page.getByTestId(`mcp-tool-${name}`),
  resource: (uri: string) => page.getByTestId(`mcp-resource-${uri}`),
  resourceTemplate: (uriTemplate: string) => page.getByTestId(`mcp-template-${uriTemplate}`),
  prompt: (name: string) => page.getByTestId(`mcp-prompt-${name}`),
  expandedUri: () => page.getByTestId('mcp-expanded-uri'),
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
  duration: () => page.getByTestId('mcp-duration'),
  failedBadge: () => page.getByTestId('mcp-failed'),
  schemaWarning: () => page.getByTestId('mcp-schema-error'),
  tab: (name: 'response' | 'messages' | 'logs') => page.getByTestId(`mcp-tab-${name}`),
  messages: () => page.getByTestId('mcp-message'),
  logEntries: () => page.getByTestId('mcp-response-pane'),
  transport: () => page.getByTestId('mcp-transport'),
  transportOption: (transport: 'http' | 'stdio') => page.getByTestId(`mcp-transport-${transport}`),
  addArgumentButton: () => page.getByTestId('mcp-arg-add'),
  argumentEditor: (index: number) => page.getByTestId('mcp-arg').nth(index).locator('.CodeMirror'),
  envRow: (index: number) => page.getByTestId('mcp-env').locator('tbody tr').nth(index),
  cwdEditor: () => page.getByTestId('mcp-cwd').locator('.CodeMirror'),
  approval: () => page.getByTestId('mcp-approval'),
  approveButton: () => page.getByTestId('mcp-approval-approve'),
  cancelApprovalButton: () => page.getByTestId('mcp-approval-cancel')
});

/** Switch the open MCP request to stdio and enter what it runs. */
export const configureStdioServer = async (
  page: Page,
  { command, args, env }: { command: string; args: string[]; env: Record<string, string> }
) => {
  await test.step('Configure a stdio server', async () => {
    const mcp = buildMcpLocators(page);
    await mcp.transport().click();
    await mcp.transportOption('stdio').click();
    await mcp.addressEditor().click();
    await page.keyboard.insertText(command);

    await selectRequestPaneTab(page, 'Arguments');
    for (const [index, arg] of args.entries()) {
      await mcp.addArgumentButton().click();
      await mcp.argumentEditor(index).click();
      await page.keyboard.insertText(arg);
    }

    await selectRequestPaneTab(page, 'Environment');
    for (const [index, [name, value]] of Object.entries(env).entries()) {
      await mcp.envRow(index).getByTestId('column-name').locator('input').fill(name);
      await mcp.envRow(index).getByTestId('column-value').locator('.CodeMirror').click();
      await page.keyboard.insertText(value);
    }
  });
};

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
