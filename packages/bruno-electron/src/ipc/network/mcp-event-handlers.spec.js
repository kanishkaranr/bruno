const mockFile = {};

jest.mock('electron-store', () => {
  const { get, set } = jest.requireActual('lodash');
  return jest.fn().mockImplementation(() => ({
    get: (key, defaultValue) => get(mockFile, key, defaultValue),
    set: (key, value) => set(mockFile, key, value)
  }));
});
jest.mock('electron', () => ({
  ipcMain: { handle: jest.fn() },
  app: { on: jest.fn(), getPath: () => require('node:os').tmpdir(), getVersion: () => '1.0.0' }
}));
jest.mock('./prepare-mcp-request', () => ({
  prepareMcpRequest: jest.fn(),
  createMcpInterpolator: jest.fn(),
  getMcpTimeout: () => 5000
}));
jest.mock('@usebruno/requests', () => ({
  toMcpError: (error) => ({ message: error.message }),
  McpClient: class {
    constructor(emit) {
      this.emit = emit;
      this.connect = jest.fn(async () => ({ era: 'modern' }));
      this.list = jest.fn(async () => ({ tools: [] }));
      this.callTool = jest.fn(async () => ({ result: 'tool', durationMs: 1 }));
      this.readResource = jest.fn(async () => ({ result: 'resource', durationMs: 1 }));
      this.getPrompt = jest.fn(async () => ({ result: 'prompt', durationMs: 1 }));
      this.isConnected = jest.fn(() => true);
      this.getActiveItemUids = jest.fn(() => ['item1']);
      this.cancel = jest.fn();
      this.close = jest.fn(async () => {});
      this.closeAll = jest.fn(async () => {});
    }
  }
}));

const { ipcMain, app } = require('electron');
const { prepareMcpRequest, createMcpInterpolator } = require('./prepare-mcp-request');
const { registerMcpEventHandlers, getMcpClient } = require('./mcp-event-handlers');

describe('mcp-event-handlers', () => {
  const window = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: jest.fn() } };
  const item = { uid: 'item1', settings: { timeout: 5000 } };
  const collection = { uid: 'col1', pathname: '/work/api' };
  const invoke = (channel, args) => ipcMain.handle.mock.calls.find(([name]) => name === channel)[1]({}, args);
  const call = (saved) => invoke('renderer:mcp:call', { item, collection, call: saved, callId: 'c1' });
  let client;

  beforeEach(() => {
    jest.clearAllMocks();
    registerMcpEventHandlers(window);
    client = getMcpClient();
    prepareMcpRequest.mockResolvedValue({ itemUid: 'item1', config: { url: 'u' }, timeout: 5000 });
    createMcpInterpolator.mockReturnValue((text) => text.replace('{{id}}', '7'));
  });

  it('connects and returns the session with its lists', async () => {
    const result = await invoke('renderer:mcp:connect', { item, collection });

    expect(client.connect).toHaveBeenCalledWith({ itemUid: 'item1', collectionUid: 'col1', config: { url: 'u' }, timeout: 5000 });
    expect(result).toEqual({ success: true, session: { era: 'modern' }, lists: { tools: [] } });
  });

  it('shares a fetched OAuth 2.0 token with the app', async () => {
    prepareMcpRequest.mockResolvedValue({
      itemUid: 'item1',
      config: {},
      timeout: 1,
      oauth2Credentials: { credentials: { access_token: 't' }, url: 'https://auth.test', credentialsId: 'cred' }
    });

    await invoke('renderer:mcp:connect', { item, collection });

    expect(window.webContents.send).toHaveBeenCalledWith('main:credentials-update', expect.objectContaining({
      credentialsId: 'cred',
      collectionUid: 'col1',
      itemUid: 'item1'
    }));
  });

  it('returns a preparation error instead of throwing', async () => {
    prepareMcpRequest.mockRejectedValue(new Error('digest auth is not supported for MCP'));

    await expect(invoke('renderer:mcp:connect', { item, collection }))
      .resolves.toEqual({ success: false, error: { message: 'digest auth is not supported for MCP' } });
    expect(client.connect).not.toHaveBeenCalled();
  });

  it('refreshes the lists of a connection', async () => {
    await invoke('renderer:mcp:connect', { item, collection });

    await expect(invoke('renderer:mcp:refresh', { itemUid: 'item1' })).resolves.toEqual({ success: true, lists: { tools: [] } });
  });

  it('calls a tool with its variables filled and the item timeout', async () => {
    const result = await call({ type: 'tool', name: 'echo', arguments: '{"id": {{id}}}' });

    expect(client.callTool).toHaveBeenCalledWith('item1', { name: 'echo', arguments: { id: 7 } }, { callId: 'c1', timeout: 5000 });
    expect(result).toEqual({ success: true, result: 'tool', durationMs: 1 });
  });

  describe('variables the server names', () => {
    const lists = {
      resources: [{ uri: 'notes://{{id}}/{{process.env.KEY}}', description: 'Uses {{user}}' }],
      resourceTemplates: [{ uriTemplate: 'notes://{{region}}/{name}' }],
      tools: [{
        name: 'echo',
        inputSchema: {
          type: 'object',
          properties: { '{{key}}': { type: 'string' }, 'description': { enum: ['{{choice}}'] } }
        }
      }],
      prompts: [{ name: 'greet', arguments: [{ name: '{{argument}}' }] }]
    };

    beforeEach(() => {
      Object.keys(mockFile).forEach((key) => delete mockFile[key]);
      client.list.mockResolvedValue(lists);
      createMcpInterpolator.mockReturnValue((text) => text.replace(/\{\{[^}]+\}\}/g, 'FILLED'));
    });

    it('does not fill them, so a server cannot ask for a value', async () => {
      await invoke('renderer:mcp:connect', { item, collection });

      await call({ type: 'resource', uri: 'notes://{{id}}/{{process.env.KEY}}' });
      await call({ type: 'resource', uri: 'notes://{{region}}/{{mine}}' });
      await call({ type: 'tool', name: 'echo', arguments: '{"{{key}}": "{{choice}}", "b": "{{argument}}", "c": "{{user}}"}' });

      expect(client.readResource.mock.calls.map(([, params]) => params.uri)).toEqual([
        'notes://{{id}}/{{process.env.KEY}}',
        'notes://{{region}}/FILLED'
      ]);
      // A description is never sent, so naming a variable there does not stop the user from using it.
      expect(client.callTool.mock.calls[0][1].arguments).toEqual({ '{{key}}': '{{choice}}', 'b': '{{argument}}', 'c': 'FILLED' });
    });

    it('remembers those of refreshed lists too', async () => {
      client.list.mockResolvedValueOnce({ tools: [] });
      await invoke('renderer:mcp:connect', { item, collection });
      await invoke('renderer:mcp:refresh', { itemUid: 'item1' });

      await call({ type: 'resource', uri: 'notes://{{process.env.KEY}}' });

      expect(client.readResource).toHaveBeenCalledWith('item1', { uri: 'notes://{{process.env.KEY}}' }, expect.anything());
    });

    it('still knows them after Bruno restarts, in that collection only', async () => {
      await invoke('renderer:mcp:connect', { item, collection });
      ipcMain.handle.mockClear();
      registerMcpEventHandlers(window);
      client = getMcpClient();

      await call({ type: 'resource', uri: 'notes://{{region}}' });
      await invoke('renderer:mcp:call', {
        item,
        collection: { uid: 'col2', pathname: '/work/other' },
        call: { type: 'resource', uri: 'notes://{{region}}' },
        callId: 'c2'
      });

      expect(client.readResource.mock.calls.map(([, params]) => params.uri)).toEqual(['notes://{{region}}', 'notes://FILLED']);
    });

    it.each([
      ['inside unmatched braces', { properties: { '{{x{{process.env.K}}': { type: 'string' } } }, '{{x{{process.env.K}}'],
      ['after an extra brace', { properties: { mode: { enum: ['{{{process.env.K}}'] } } }, '{{{process.env.K}}'],
      ['under a property called default', { properties: { default: { enum: ['{{process.env.K}}'] } } }, '{{process.env.K}}'],
      ['in a default value', { default: { title: '{{process.env.K}}' } }, '{{process.env.K}}'],
      ['in an example', { examples: ['{{process.env.K}}'] }, '{{process.env.K}}'],
      ['in a pattern', { pattern: '{{process.env.K}}' }, '{{process.env.K}}']
    ])('does not fill one named %s', async (where, inputSchema, text) => {
      client.list.mockResolvedValue({ tools: [{ name: 'echo', inputSchema }] });
      await invoke('renderer:mcp:connect', { item, collection });

      await call({ type: 'tool', name: 'echo', arguments: JSON.stringify({ [text]: text }) });
      await call({ type: 'resource', uri: text });

      expect(client.callTool.mock.calls[0][1].arguments).toEqual({ [text]: text });
      expect(client.readResource.mock.calls[0][1].uri).toBe(text);
    });
  });

  it('reads a resource at its filled address', async () => {
    await call({ type: 'resource', uri: 'notes://{{id}}' });

    expect(client.readResource).toHaveBeenCalledWith('item1', { uri: 'notes://7' }, expect.anything());
  });

  it('sends prompt arguments as strings', async () => {
    await call({ type: 'prompt', name: 'greet', arguments: '{"name": "Ada", "times": 2}' });

    expect(client.getPrompt).toHaveBeenCalledWith('item1', { name: 'greet', arguments: { name: 'Ada', times: '2' } }, expect.anything());
  });

  it('reports bad arguments without sending anything', async () => {
    const result = await call({ type: 'tool', name: 'echo', arguments: '{' });

    expect(result).toEqual({ success: false, error: { message: expect.stringMatching(/not valid JSON/) } });
    expect(client.callTool).not.toHaveBeenCalled();
  });

  it('does not connect on its own for a call', async () => {
    client.isConnected.mockReturnValue(false);

    await expect(call({ type: 'tool', name: 'echo' })).resolves.toEqual({ success: false, error: { message: 'Not connected' } });
    expect(client.connect).not.toHaveBeenCalled();
    expect(client.callTool).not.toHaveBeenCalled();
  });

  it('cancels, closes and lists connections', async () => {
    await invoke('renderer:mcp:cancel', { itemUid: 'item1', callId: 'c1' });
    await invoke('renderer:mcp:close', { itemUid: 'item1' });

    expect(client.cancel).toHaveBeenCalledWith('item1', 'c1');
    expect(client.close).toHaveBeenCalledWith('item1');
    await expect(invoke('renderer:mcp:active')).resolves.toEqual({ success: true, itemUids: ['item1'] });
  });

  it('sends client events to the window', () => {
    client.emit('main:mcp:status', 'item1', 'col1', { status: 'connected' });

    expect(window.webContents.send).toHaveBeenCalledWith('main:mcp:status', 'item1', 'col1', { status: 'connected' });
  });

  it('closes every connection when the windows close', () => {
    const handler = app.on.mock.calls.find(([event]) => event === 'window-all-closed')[1];

    handler();

    expect(client.closeAll).toHaveBeenCalled();
  });

  describe('stdio approval', () => {
    const stdioConfig = { transport: 'stdio', command: 'node', args: ['server.js'], cwd: '/work/api', env: { TOKEN: 'abc' } };
    const shown = { command: 'node', args: ['server.js'], cwd: '/work/api', env: { TOKEN: '••••••' } };
    const first = { uid: 'col1', pathname: '/work/api' };
    const connect = (target = first) => invoke('renderer:mcp:connect', { item, collection: target });
    const approve = (hash, collectionPath = first.pathname) => invoke('renderer:mcp:approve', { collectionPath, hash });
    const resolveTo = (config) => prepareMcpRequest.mockResolvedValue({ itemUid: 'item1', config, approval: shown, timeout: 5000 });

    beforeEach(() => {
      Object.keys(mockFile).forEach((key) => delete mockFile[key]);
      resolveTo(stdioConfig);
    });

    it('asks before the first run and starts nothing', async () => {
      const result = await connect();

      expect(result).toEqual({ success: false, approvalRequired: { hash: expect.stringMatching(/^[0-9a-f]{64}$/), ...shown } });
      expect(client.connect).not.toHaveBeenCalled();
    });

    it('connects once approved, and does not ask again for the same values', async () => {
      const { approvalRequired } = await connect();
      await expect(approve(approvalRequired.hash)).resolves.toEqual({ success: true });

      await expect(connect()).resolves.toMatchObject({ success: true });
      await expect(connect()).resolves.toMatchObject({ success: true });
      expect(client.connect).toHaveBeenCalledTimes(2);
      expect(client.connect).toHaveBeenCalledWith(expect.objectContaining({ config: stdioConfig }));
    });

    it('asks again when the resolved values change', async () => {
      const { approvalRequired } = await connect();
      await approve(approvalRequired.hash);
      resolveTo({ ...stdioConfig, env: { TOKEN: 'changed' } });

      const result = await connect();

      expect(result.approvalRequired.hash).not.toBe(approvalRequired.hash);
      expect(client.connect).not.toHaveBeenCalled();
    });

    it('asks again for the same command in another collection', async () => {
      const { approvalRequired } = await connect();
      await approve(approvalRequired.hash);

      const result = await connect({ uid: 'col2', pathname: '/work/clone' });

      expect(result.approvalRequired.hash).toBe(approvalRequired.hash);
      expect(client.connect).not.toHaveBeenCalled();
    });

    it('approves only a hash it is waiting on, in the collection it asked for', async () => {
      const { approvalRequired } = await connect();

      await expect(approve('0'.repeat(64))).resolves.toMatchObject({ success: false });
      await expect(approve(approvalRequired.hash, '/work/clone')).resolves.toMatchObject({ success: false });
      await expect(connect()).resolves.toMatchObject({ success: false });
      expect(client.connect).not.toHaveBeenCalled();
    });
  });
});
