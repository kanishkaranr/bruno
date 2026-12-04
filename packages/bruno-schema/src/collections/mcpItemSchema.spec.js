const { expect } = require('@jest/globals');
const { uuid } = require('../utils/testUtils');
const { itemSchema } = require('./index');

describe('MCP item schema', () => {
  const makeItem = () => ({
    uid: uuid(),
    type: 'mcp-request',
    name: 'Notes server',
    seq: 1,
    settings: { timeout: 5000 },
    request: {
      transport: 'stdio',
      url: '',
      headers: [{ uid: uuid(), name: 'X-Tenant', value: 'a', enabled: true }],
      auth: { mode: 'inherit' },
      command: 'npx',
      args: ['-y', 'a b', ''],
      cwd: './server',
      env: [{ uid: uuid(), name: 'DEBUG', value: '1', enabled: false }],
      body: {
        mode: 'mcp',
        mcp: [
          { uid: uuid(), title: 'Search', type: 'tool', name: 'search', uri: '', arguments: '{"n": {{count}}}', selected: true },
          { uid: uuid(), title: 'First note', type: 'resource', name: '', uri: 'notes://one', arguments: '', selected: false }
        ]
      },
      vars: { req: [{ uid: uuid(), name: 'count', value: '1', enabled: true }], res: [] },
      docs: 'Notes'
    }
  });

  it('keeps every field of an MCP request', async () => {
    const item = makeItem();

    await expect(itemSchema.validate(item)).resolves.toMatchObject(item);
  });

  it('rejects a call type it does not know', async () => {
    const item = makeItem();
    item.request.body.mcp[0].type = 'sampling';

    await expect(itemSchema.validate(item)).rejects.toThrow();
  });

  it('requires a request', async () => {
    const { request, ...item } = makeItem();

    await expect(itemSchema.validate(item)).rejects.toThrow('request is required when item-type is mcp-request');
  });
});
