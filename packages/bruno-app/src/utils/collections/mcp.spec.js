const { describe, it, expect } = require('@jest/globals');
import { transformRequestToSaveToFilesystem, transformCollectionToSaveToExportAsFile, isItemARequest } from './index';

const mcpItem = () => ({
  uid: 'i1',
  type: 'mcp-request',
  name: 'Orders server',
  seq: 2,
  settings: { timeout: 5000 },
  request: {
    transport: 'stdio',
    url: 'https://mcp.test/mcp',
    headers: [{ uid: 'h1', name: 'X-Tenant', value: 'a', enabled: true }],
    auth: { mode: 'bearer', bearer: { token: 't' } },
    command: 'npx',
    args: ['-y', 'a b', ''],
    cwd: './server',
    env: [{ uid: 'e1', name: 'DEBUG', value: '1', enabled: false }],
    body: { mode: 'mcp', mcp: [{ uid: 'c1', title: 'Search', type: 'tool', name: 'search', uri: '', arguments: '{}', selected: true }] },
    vars: { req: [], res: [] },
    docs: 'Orders'
  }
});

const KEPT = ['transport', 'url', 'headers', 'command', 'args', 'cwd', 'env', 'body', 'docs'];

describe('MCP items', () => {
  it('count as requests', () => {
    expect(isItemARequest(mcpItem())).toBe(true);
  });

  it('are saved with their server settings and saved calls, without HTTP fields', () => {
    const item = mcpItem();
    const { request, settings } = transformRequestToSaveToFilesystem(item);

    KEPT.forEach((key) => expect(request[key]).toEqual(item.request[key]));
    expect(request.auth).toEqual(item.request.auth);
    expect(settings).toEqual(item.settings);
    expect(request).not.toHaveProperty('method');
    expect(request).not.toHaveProperty('params');
  });

  it('are saved from the draft when there is one', () => {
    const draft = mcpItem();
    draft.request.command = 'node';

    expect(transformRequestToSaveToFilesystem({ ...mcpItem(), draft }).request.command).toBe('node');
  });

  it('keep their fields in a collection export', () => {
    const [exported] = transformCollectionToSaveToExportAsFile({ uid: 'c', name: 'Col', items: [mcpItem()] }).items;

    KEPT.forEach((key) => expect(exported.request[key]).toEqual(mcpItem().request[key]));
    expect(exported.request.auth).toEqual(mcpItem().request.auth);
    expect(exported.request).not.toHaveProperty('method');
  });
});
