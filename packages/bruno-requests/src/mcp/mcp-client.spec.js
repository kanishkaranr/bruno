import path from 'node:path';
import { McpClient } from './mcp-client';
import { createModernFetch } from './test-support/modern-server';
import { createLegacyFetch } from './test-support/legacy-server';

const URL_UNDER_TEST = 'http://mcp.test/mcp';
const STDIO_SERVER = path.join(__dirname, 'test-support/stdio-server.js');

const waitFor = async (check) => {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('condition not met');
};

const jsonResponse = (body) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

// A modern server whose answer to `method` is replaced with `result`.
const createOverriddenFetch = (method, result, seen = []) => {
  const server = createModernFetch();
  return async (url, init) => {
    const message = init.body ? JSON.parse(init.body) : null;
    if (message?.method !== method) return server(url, init);
    seen.push(message);
    return jsonResponse({ jsonrpc: '2.0', id: message.id, result });
  };
};

describe('McpClient', () => {
  let events;
  let client;

  const connectArgs = (fetch, extra = {}) => ({
    itemUid: 'item1',
    collectionUid: 'col1',
    config: { transport: 'http', url: URL_UNDER_TEST, headers: {}, fetch },
    timeout: 5000,
    ...extra
  });

  const eventsOn = (channel) => events.filter((event) => event.channel === channel).map((event) => event.payload);
  const statuses = () => eventsOn('main:mcp:status').map((payload) => payload.status);
  const echo = (text, options = { callId: 'c1' }) =>
    client.callTool('item1', { name: 'echo', arguments: { text } }, options);

  beforeEach(() => {
    events = [];
    client = new McpClient((channel, itemUid, collectionUid, payload) => {
      events.push({ channel, itemUid, collectionUid, payload });
    });
  });

  afterEach(async () => {
    await client.closeAll();
  });

  it.each([
    ['modern', createModernFetch],
    ['legacy', createLegacyFetch]
  ])('connects and calls a tool on a %s server', async (era, makeFetch) => {
    const session = await client.connect(connectArgs(makeFetch()));
    expect(session.era).toBe(era);
    expect(session.serverInfo.name).toBe(`${era}-test`);

    const { tools } = await client.list('item1');
    expect(tools.map((tool) => tool.name)).toContain('echo');

    const { result, durationMs } = await echo('hi');
    expect(result.content[0].text).toBe('hi');
    expect(durationMs).toBeGreaterThanOrEqual(0);
  });

  it('lists empty arrays for capabilities the server does not advertise', async () => {
    await client.connect(connectArgs(createLegacyFetch()));
    const lists = await client.list('item1');
    expect(lists.resources).toEqual([]);
    expect(lists.resourceTemplates).toEqual([]);
    expect(lists.prompts).toEqual([]);
  });

  it('returns isError results instead of throwing', async () => {
    await client.connect(connectArgs(createModernFetch()));
    const { result } = await client.callTool('item1', { name: 'fail', arguments: {} }, { callId: 'c1' });
    expect(result.isError).toBe(true);
  });

  it('emits sent and received messages', async () => {
    await client.connect(connectArgs(createLegacyFetch()));
    await echo('hi');

    const messages = eventsOn('main:mcp:message');
    const initialize = messages.find((m) => m.direction === 'sent' && m.message.method === 'initialize');
    const sent = messages.find((m) => m.direction === 'sent' && m.message.method === 'tools/call');
    expect(initialize).toBeDefined();
    expect(sent).toBeDefined();
    expect(messages.some((m) => m.direction === 'received' && m.message.id === sent.message.id)).toBe(true);
  });

  it('sends configured headers', async () => {
    const seen = [];
    const server = createLegacyFetch();
    const fetch = (url, init) => {
      seen.push(new Headers(init.headers).get('x-test'));
      return server(url, init);
    };

    await client.connect(connectArgs(fetch, { config: { transport: 'http', url: URL_UNDER_TEST, headers: { 'x-test': '1' }, fetch } }));

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((value) => value === '1')).toBe(true);
  });

  it('reports HTTP status and body on 401', async () => {
    const fetch = async () => new Response('token expired', { status: 401 });

    await expect(client.connect(connectArgs(fetch))).rejects.toMatchObject({
      status: 401,
      data: 'token expired',
      message: expect.any(String)
    });
    expect(statuses()).toEqual(['connecting', 'error']);
    expect(eventsOn('main:mcp:status')[1].error.status).toBe(401);
    expect(client.isConnected('item1')).toBe(false);
  });

  it('keeps a response the SDK rejects visible in messages', async () => {
    const fetch = createLegacyFetch((message) =>
      message.method === 'tools/call' ? { jsonrpc: '2.0', id: message.id, result: { content: 5 } } : null
    );
    await client.connect(connectArgs(fetch));

    await expect(echo('hi')).rejects.toMatchObject({ message: expect.any(String) });

    const received = eventsOn('main:mcp:message').filter((m) => m.direction === 'received');
    expect(received.some((m) => m.message.result?.content === 5)).toBe(true);
  });

  it('times out a slow call and stays connected', async () => {
    await client.connect(connectArgs(createModernFetch()));

    await expect(
      client.callTool('item1', { name: 'slow', arguments: {} }, { callId: 'c1', timeout: 50 })
    ).rejects.toMatchObject({ message: expect.stringMatching(/timed? ?out/i) });

    expect(client.isConnected('item1')).toBe(true);
  });

  it('cancel() rejects the pending call', async () => {
    await client.connect(connectArgs(createModernFetch()));

    const pending = client.callTool('item1', { name: 'slow', arguments: {} }, { callId: 'c1' });
    const assertion = expect(pending).rejects.toMatchObject({ message: expect.stringMatching(/cancel|abort/i) });
    client.cancel('item1', 'c1');

    await assertion;
  });

  it('close() emits disconnected and isConnected is false', async () => {
    await client.connect(connectArgs(createLegacyFetch()));
    expect(client.isConnected('item1')).toBe(true);

    await client.close('item1');

    expect(client.isConnected('item1')).toBe(false);
    expect(statuses()).toEqual(['connecting', 'connected', 'disconnected']);
    await expect(echo('hi')).rejects.toMatchObject({ message: 'Not connected' });
  });

  it('connecting the same item twice closes the first connection', async () => {
    await client.connect(connectArgs(createLegacyFetch()));
    await client.connect(connectArgs(createLegacyFetch()));

    expect(statuses()).toEqual(['connecting', 'connected', 'disconnected', 'connecting', 'connected']);
    expect((await echo('again')).result.content[0].text).toBe('again');
  });

  it('closeForCollection() closes only that collection', async () => {
    await client.connect(connectArgs(createLegacyFetch()));
    await client.connect(connectArgs(createLegacyFetch(), { itemUid: 'item2', collectionUid: 'col2' }));

    await client.closeForCollection('col1');

    expect(client.isConnected('item1')).toBe(false);
    expect(client.isConnected('item2')).toBe(true);
  });

  it('truncates a logged message over 1048576 bytes but returns the full result', async () => {
    await client.connect(connectArgs(createLegacyFetch()));
    const big = 'a'.repeat(1048576 + 10);

    const { result } = await echo(big);

    expect(result.content[0].text).toHaveLength(big.length);
    const received = eventsOn('main:mcp:message').filter((m) => m.direction === 'received' && m.truncated);
    expect(received).toHaveLength(1);
    expect(typeof received[0].message).toBe('string');
    expect(received[0].message.length).toBeLessThanOrEqual(1048576);
  });

  describe('stdio', () => {
    const stdioArgs = (flags = [], config = {}) => ({
      itemUid: 'item1',
      collectionUid: 'col1',
      config: { transport: 'stdio', command: process.execPath, args: [STDIO_SERVER, ...flags], cwd: __dirname, env: {}, ...config },
      timeout: 5000
    });
    const stderr = () => eventsOn('main:mcp:log').map((payload) => payload.text).join('');

    it('connects over stdio and calls echo', async () => {
      const session = await client.connect(stdioArgs());
      expect(session.era).toBe('legacy');
      expect((await echo('over stdio')).result.content[0].text).toBe('over stdio');
    });

    it('emits stderr as log events', async () => {
      await client.connect(stdioArgs());
      await waitFor(() => stderr().includes('pid='));
    });

    it('does not pass the parent environment through', async () => {
      process.env.BRUNO_PARENT_ONLY = 'leaked';
      try {
        await client.connect(stdioArgs(['--print-env', 'BRUNO_PARENT_ONLY']));
        await waitFor(() => stderr().includes('env=[]'));
      } finally {
        delete process.env.BRUNO_PARENT_ONLY;
      }
    });

    it('passes configured environment variables', async () => {
      await client.connect(stdioArgs(['--print-env', 'BRUNO_CONFIGURED'], { env: { BRUNO_CONFIGURED: 'yes' } }));
      await waitFor(() => stderr().includes('env=[yes]'));
    });

    it('passes arguments with spaces and empty arguments unchanged', async () => {
      await client.connect(stdioArgs(['--echo-args', 'a b', '']));
      await waitFor(() => stderr().includes(`args=${JSON.stringify(['--echo-args', 'a b', ''])}`));
    });

    it('reports a missing command by name', async () => {
      await expect(client.connect(stdioArgs([], { command: 'bruno-no-such-command' }))).rejects.toMatchObject({
        message: expect.stringContaining('bruno-no-such-command')
      });
      expect(statuses()).toEqual(['connecting', 'error']);
    });

    it('fails the pending call with the exit code when the process exits', async () => {
      await client.connect(stdioArgs(['--exit-on-call']));

      await expect(echo('boom')).rejects.toMatchObject({ exitCode: 3, stderr: expect.stringContaining('pid=') });

      expect(statuses()).toEqual(['connecting', 'connected', 'disconnected']);
      expect(client.isConnected('item1')).toBe(false);
    });

    it('survives a non-JSON line on stdout', async () => {
      await client.connect(stdioArgs(['--noise']));
      expect((await echo('still here')).result.content[0].text).toBe('still here');
    });

    it('closeAll() leaves no child process', async () => {
      await client.connect(stdioArgs());
      await waitFor(() => stderr().includes('pid='));
      const pid = Number(stderr().match(/pid=(\d+)/)[1]);

      await client.closeAll();

      expect(() => process.kill(pid, 0)).toThrow();
    });
  });

  it('reads a resource and gets a prompt', async () => {
    await client.connect(connectArgs(createModernFetch()));
    const lists = await client.list('item1');
    expect(lists.resources.map((resource) => resource.uri)).toEqual(['notes://one']);
    expect(lists.prompts.map((prompt) => prompt.name)).toEqual(['greet']);

    const resource = await client.readResource('item1', { uri: 'notes://one' }, { callId: 'r1' });
    expect(resource.result.contents[0].text).toBe('first note');

    const prompt = await client.getPrompt('item1', { name: 'greet', arguments: { name: 'Ada' } }, { callId: 'p1' });
    expect(prompt.result.messages[0].content.text).toBe('Greet Ada');
  });

  it('asks the server every time instead of serving cached results', async () => {
    const seen = [];
    const fetch = createOverriddenFetch(
      'resources/read',
      { resultType: 'complete', contents: [{ uri: 'notes://one', text: 'x' }], ttlMs: 60000, cacheScope: 'private' },
      seen
    );
    await client.connect(connectArgs(fetch));

    await client.readResource('item1', { uri: 'notes://one' }, { callId: 'r1' });
    await client.readResource('item1', { uri: 'notes://one' }, { callId: 'r2' });

    expect(seen).toHaveLength(2);
  });

  // A legacy server with the given capabilities, answering every other method as usual.
  const legacyWith = (capabilities, override) => createLegacyFetch((message) => {
    if (message.method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id: message.id,
        result: { protocolVersion: '2025-06-18', capabilities, serverInfo: { name: 'legacy-test', version: '1.0.0' } }
      };
    }
    return override?.(message);
  });

  const failure = (message, code) => ({ jsonrpc: '2.0', id: message.id, error: { code, message: 'broken' } });

  it('lists nothing for a list method the server does not implement', async () => {
    const fetch = legacyWith({ tools: {}, resources: {} }, (message) => {
      if (message.method === 'resources/list') return { jsonrpc: '2.0', id: message.id, result: { resources: [] } };
      return null;
    });
    await client.connect(connectArgs(fetch));

    const lists = await client.list('item1');

    expect(lists.resourceTemplates).toEqual([]);
    expect(lists.errors).toBeUndefined();
  });

  it('keeps the other lists when one of them fails', async () => {
    const fetch = legacyWith({ tools: {}, prompts: {} }, (message) =>
      message.method === 'prompts/list' ? failure(message, -32603) : null
    );
    await client.connect(connectArgs(fetch));

    const lists = await client.list('item1');

    expect(lists.tools.map((tool) => tool.name)).toEqual(['echo']);
    expect(lists.prompts).toEqual([]);
    expect(lists.errors).toEqual([expect.objectContaining({ kind: 'prompts', code: -32603 })]);
  });

  it('follows a list over its pages', async () => {
    const page = (message, name, nextCursor) => ({
      jsonrpc: '2.0',
      id: message.id,
      result: { tools: [{ name, inputSchema: { type: 'object' } }], ...(nextCursor && { nextCursor }) }
    });
    const fetch = legacyWith({ tools: {} }, (message) => {
      if (message.method !== 'tools/list') return null;
      return message.params?.cursor ? page(message, 'second', undefined) : page(message, 'first', 'more');
    });
    await client.connect(connectArgs(fetch));

    const { tools } = await client.list('item1');

    expect(tools.map((tool) => tool.name)).toEqual(['first', 'second']);
  });

  it('reports a list-changed notice with its kind', async () => {
    const server = legacyWith({ tools: { listChanged: true } });
    const fetch = async (url, init = {}) => {
      const message = init.body ? JSON.parse(init.body) : null;
      if (message?.method !== 'tools/call') return server(url, init);

      const events = [
        { jsonrpc: '2.0', method: 'notifications/tools/list_changed' },
        { jsonrpc: '2.0', id: message.id, result: { content: [] } }
      ];
      return new Response(events.map((event) => `event: message\ndata: ${JSON.stringify(event)}\n\n`).join(''), {
        status: 200,
        headers: { 'content-type': 'text/event-stream' }
      });
    };
    await client.connect(connectArgs(fetch));

    await echo('hi');

    await waitFor(() => eventsOn('main:mcp:list-changed').length > 0);
    expect(eventsOn('main:mcp:list-changed')).toEqual([{ kind: 'tools' }]);
  });

  it('does not wait on a server that never answers the end of its session', async () => {
    const server = createLegacyFetch();
    const fetch = async (url, init = {}) => {
      if (init.method === 'DELETE') return new Promise(() => {});
      const response = await server(url, init);
      response.headers.set('mcp-session-id', 'session-1');
      return response;
    };
    await client.connect(connectArgs(fetch));

    await client.close('item1');

    expect(client.isConnected('item1')).toBe(false);
  });

  it('does not come back connected when closed while connecting', async () => {
    const server = createLegacyFetch();
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    let asked = false;
    const fetch = async (url, init) => {
      if (init.body?.includes('"initialize"')) {
        asked = true;
        await held;
      }
      return server(url, init);
    };

    const connecting = client.connect(connectArgs(fetch));
    const assertion = expect(connecting).rejects.toMatchObject({ message: expect.any(String) });
    await waitFor(() => asked);
    await client.close('item1');
    release();

    await assertion;
    expect(client.isConnected('item1')).toBe(false);
    expect(statuses()).toEqual(['connecting', 'disconnected']);
  });

  it('returns an input_required result as received', async () => {
    const fetch = createOverriddenFetch('tools/call', { resultType: 'input_required', requestState: 'abc' });
    await client.connect(connectArgs(fetch));

    const { result } = await echo('hi');

    expect(result).toMatchObject({ resultType: 'input_required', requestState: 'abc' });
  });
});
