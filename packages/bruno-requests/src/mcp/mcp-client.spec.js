import { McpClient } from './mcp-client';
import { createModernFetch } from './test-support/modern-server';
import { createLegacyFetch } from './test-support/legacy-server';

const URL_UNDER_TEST = 'http://mcp.test/mcp';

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
});
