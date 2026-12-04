import { Page } from '../../playwright';

export const buildMcpLocators = (page: Page) => ({
  addressEditor: () => page.getByTestId('mcp-address').locator('.CodeMirror'),
  connectButton: () => page.getByTestId('mcp-connect'),
  connectedStrip: () => page.getByTestId('mcp-connected-strip'),
  serverInfo: () => page.getByTestId('mcp-server-info'),
  error: () => page.getByTestId('mcp-error'),
  responsePane: () => page.getByTestId('mcp-response-pane')
});
