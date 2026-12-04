import parseItem from '../parseItem';
import stringifyItem from '../stringifyItem';

const withoutUids = (value: any): any => {
  if (Array.isArray(value)) return value.map(withoutUids);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'uid')
      .map(([key, entry]) => [key, withoutUids(entry)])
  );
};

const roundTrip = (item: any): any => withoutUids(parseItem(stringifyItem(item)));

const makeItem = (request: any): any => ({
  uid: 'item',
  type: 'mcp-request',
  seq: 3,
  name: 'Notes server',
  tags: ['smoke'],
  settings: { timeout: 5000 },
  request: {
    transport: 'http',
    url: '',
    headers: [],
    auth: { mode: 'inherit' },
    command: '',
    args: [],
    cwd: '',
    env: [],
    body: { mode: 'mcp', mcp: [] },
    vars: { req: [], res: [] },
    docs: '',
    ...request
  }
});

const httpItem = makeItem({
  url: 'https://mcp.test/mcp',
  headers: [{ uid: 'h1', name: 'X-Tenant', value: '{{tenant}}', enabled: true }],
  auth: { mode: 'bearer', bearer: { token: '{{token}}' } },
  docs: 'Notes',
  body: {
    mode: 'mcp',
    mcp: [
      { uid: 'c1', title: 'Search', type: 'tool', name: 'search', uri: '', arguments: '{"n": {{count}}}', selected: true },
      { uid: 'c2', title: 'First note', type: 'resource', name: '', uri: 'notes://one', arguments: '', selected: false }
    ]
  }
});

const stdioItem = makeItem({
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'a b', ''],
  cwd: './server',
  env: [
    { uid: 'e1', name: 'TOKEN', value: '{{token}}', enabled: true },
    { uid: 'e2', name: 'DEBUG', value: '1', enabled: false }
  ]
});

describe('mcp request yml', () => {
  it('round-trips an HTTP server with saved calls', () => {
    const parsed = roundTrip(httpItem);

    expect(parsed).toMatchObject({ type: 'mcp-request', name: 'Notes server', seq: 3, tags: ['smoke'], settings: { timeout: 5000 } });
    expect(parsed.request).toEqual({
      ...withoutUids(httpItem.request),
      auth: expect.objectContaining({ mode: 'bearer', bearer: { token: '{{token}}' } })
    });
  });

  it('round-trips a stdio server, keeping argument boundaries and disabled env entries', () => {
    const { request } = roundTrip(stdioItem);

    expect(request).toEqual({
      ...withoutUids(stdioItem.request),
      auth: expect.objectContaining({ mode: 'inherit' })
    });
  });

  it.each([
    '{"n": {{count}}}',
    '{\n  "n": {{count}}\n}',
    '{\n  "text": "trailing newline"\n}\n'
  ])('keeps argument text %j unchanged', (args) => {
    const item = makeItem({ body: { mode: 'mcp', mcp: [{ uid: 'c1', title: 'Call', type: 'tool', name: 'echo', arguments: args }] } });

    expect(roundTrip(item).request.body.mcp[0].arguments).toBe(args);
  });

  it('gives every saved call a uid', () => {
    const calls = (parseItem(stringifyItem(httpItem)).request as any).body.mcp;

    expect(new Set(calls.map((call: any) => call.uid)).size).toBe(2);
  });

  it('does not write empty fields', () => {
    const yml = stringifyItem(makeItem({}));

    expect(yml).toContain('type: mcp');
    expect(yml).toContain('transport: http');
    for (const key of ['url:', 'headers:', 'command:', 'args:', 'cwd:', 'env:', 'calls:', 'runtime:', 'docs:']) {
      expect(yml).not.toContain(key);
    }
  });

  it('defaults absent fields', () => {
    const parsed = withoutUids(parseItem('info:\n  name: Bare\n  type: mcp\n'));

    expect(parsed.settings).toEqual({ timeout: 30000 });
    expect(parsed.request).toEqual({
      transport: 'http',
      url: '',
      headers: [],
      auth: expect.objectContaining({ mode: 'none' }),
      command: '',
      args: [],
      cwd: '',
      env: [],
      body: { mode: 'mcp', mcp: [] },
      vars: { req: [], res: [] },
      docs: ''
    });
  });

  it('reads hand-written numeric args as text', () => {
    const parsed = parseItem('info:\n  name: Bare\n  type: mcp\nmcp:\n  transport: stdio\n  command: server\n  args:\n    - --port\n    - 8080\n');

    expect((parsed.request as any).args).toEqual(['--port', '8080']);
  });
});
