import { describe, it, expect } from '@jest/globals';
import { brunoToOpenCollection } from '../../src/opencollection/bruno-to-opencollection';
import { openCollectionToBruno } from '../../src/opencollection/opencollection-to-bruno';
import { brunoToPostman } from '../../src/postman/bruno-to-postman';

const mcpItem = () => ({
  uid: 'i1',
  type: 'mcp-request',
  name: 'Orders server',
  seq: 2,
  tags: ['smoke'],
  settings: { timeout: 5000 },
  request: {
    transport: 'stdio',
    url: 'https://mcp.test/mcp',
    headers: [{ uid: 'h1', name: 'X-Tenant', value: 'a', enabled: false }],
    auth: { mode: 'bearer', bearer: { token: '{{token}}' } },
    command: 'npx',
    args: ['-y', 'a b', ''],
    cwd: './server',
    env: [{ uid: 'e1', name: 'DEBUG', value: '1', enabled: false }],
    body: {
      mode: 'mcp',
      mcp: [
        { uid: 'c1', title: 'Search', type: 'tool', name: 'search', uri: '', arguments: '{"n": {{count}}}', selected: true },
        { uid: 'c2', title: 'Note', type: 'resource', name: '', uri: 'notes://one', arguments: '', selected: false }
      ]
    },
    vars: { req: [{ uid: 'v1', name: 'count', value: '1', enabled: true }], res: [] },
    docs: 'Orders'
  }
});

const collection = (items) => ({ uid: 'c', name: 'Col', version: '1', items });

const withoutUids = (value) => {
  if (Array.isArray(value)) return value.map(withoutUids);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'uid')
      .map(([key, entry]) => [key, withoutUids(entry)])
  );
};

describe('MCP items', () => {
  it('survive a round trip through OpenCollection', () => {
    const exported = brunoToOpenCollection(collection([mcpItem()]));
    const [imported] = openCollectionToBruno(exported).items;

    expect(exported.items[0].info.type).toBe('mcp');
    expect(exported.items[0].mcp.calls).toHaveLength(2);
    expect(imported).toMatchObject({ type: 'mcp-request', name: 'Orders server', seq: 2, tags: ['smoke'], settings: { timeout: 5000 } });
    expect(withoutUids(imported.request)).toMatchObject(withoutUids(mcpItem().request));
    expect(imported.request.body.mcp.every((call) => call.uid)).toBe(true);
    expect(imported.request.env.every((entry) => entry.uid)).toBe(true);
  });

  it('are left out of a Postman export without affecting their siblings', () => {
    const http = {
      uid: 'i2',
      type: 'http-request',
      name: 'Ping',
      seq: 1,
      request: { method: 'GET', url: 'https://api.test', headers: [], params: [], body: { mode: 'none' }, auth: { mode: 'none' } }
    };

    const exported = brunoToPostman(collection([mcpItem(), http]));

    expect(exported.item.map((item) => item.name)).toEqual(['Ping']);
  });
});
