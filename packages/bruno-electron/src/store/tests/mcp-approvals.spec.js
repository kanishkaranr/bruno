const mockFile = {};

jest.mock('electron-store', () => {
  const { get, set } = jest.requireActual('lodash');
  const clone = (value) => JSON.parse(JSON.stringify(value));
  return jest.fn().mockImplementation(() => ({
    get: (key, defaultValue) => (get(mockFile, key) === undefined ? defaultValue : clone(get(mockFile, key))),
    set: (key, value) => set(mockFile, key, clone(value))
  }));
});

const path = require('node:path');
const { hashStdioConfig, McpApprovalStore } = require('../mcp-approvals');

const config = { command: 'node', args: ['server.js', '--stdio'], cwd: '/work/api', env: { A: '1', B: '2' } };

describe('hashStdioConfig', () => {
  it('is a sha256 that ignores the order of env entries', () => {
    expect(hashStdioConfig(config)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashStdioConfig({ ...config, env: { B: '2', A: '1' } })).toBe(hashStdioConfig(config));
  });

  it.each([
    ['command', { command: 'deno' }],
    ['an argument', { args: ['server.js', '--http'] }],
    ['argument boundaries', { args: ['server.js --stdio'] }],
    ['argument order', { args: ['--stdio', 'server.js'] }],
    ['cwd', { cwd: '/work/web' }],
    ['an env name', { env: { A: '1', C: '2' } }],
    ['an env value', { env: { A: '1', B: '3' } }]
  ])('changes with %s', (_, change) => {
    expect(hashStdioConfig({ ...config, ...change })).not.toBe(hashStdioConfig(config));
  });
});

describe('McpApprovalStore', () => {
  const collection = path.resolve('/work/my.collection');

  beforeEach(() => Object.keys(mockFile).forEach((key) => delete mockFile[key]));

  it('remembers an approval for that collection only', () => {
    new McpApprovalStore().approve(collection, 'hash1');

    const store = new McpApprovalStore();
    expect(store.isApproved(collection, 'hash1')).toBe(true);
    expect(store.isApproved(collection, 'hash2')).toBe(false);
    expect(store.isApproved(path.resolve('/work/clone'), 'hash1')).toBe(false);
  });

  it('keeps earlier approvals, so switching back to an approved environment does not ask', () => {
    const store = new McpApprovalStore();
    store.approve(collection, 'hash1');
    store.approve(collection, 'hash2');

    expect(store.isApproved(collection, 'hash1')).toBe(true);
    expect(store.isApproved(collection, 'hash2')).toBe(true);
  });
});
