import { parseBruRequest, stringifyBruRequest } from '../index';
import parseItem from '../../yml/parseItem';
import stringifyItem from '../../yml/stringifyItem';

const withoutUids = (value: any): any => {
  if (Array.isArray(value)) return value.map(withoutUids);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'uid')
      .map(([key, entry]) => [key, withoutUids(entry)])
  );
};

const item = {
  type: 'mcp-request',
  name: 'Orders server',
  seq: 2,
  tags: ['smoke'],
  settings: { timeout: 5000 },
  request: {
    transport: 'stdio',
    url: 'https://mcp.test/mcp',
    headers: [{ name: 'X-Tenant', value: '{{tenant}}', enabled: false }],
    auth: { mode: 'bearer', bearer: { token: '{{token}}' } },
    command: 'npx',
    args: ['-y', 'a b', ''],
    cwd: './server',
    env: [
      { name: 'DEBUG', value: '1', enabled: false },
      { name: 'API_KEY', value: '{{apiKey}}', enabled: true }
    ],
    body: {
      mode: 'mcp',
      mcp: [
        { title: 'Search', type: 'tool', name: 'search', uri: '', arguments: '{\n  "n": {{count}}\n}', selected: true },
        { title: 'First note', type: 'resource', name: '', uri: 'notes://one', arguments: '', selected: false }
      ]
    },
    vars: { req: [{ name: 'count', value: '1', enabled: true }], res: [] },
    docs: 'Orders'
  }
};

describe('mcp request bru', () => {
  it('reads back what it writes', () => {
    const text = stringifyBruRequest(item);
    const parsed = parseBruRequest(text);

    expect(text).toContain('type: mcp');
    expect(parsed).toMatchObject({ type: 'mcp-request', name: 'Orders server', seq: 2, tags: ['smoke'], settings: { timeout: 5000 } });
    expect(withoutUids(parsed.request)).toMatchObject(item.request);
    expect(parsed.request).not.toHaveProperty('method');
    expect(stringifyBruRequest(parsed)).toBe(text);
  });

  it('keeps every field when moved to yml', () => {
    const fromBru = parseBruRequest(stringifyBruRequest(item));
    const fromYml: any = parseItem(stringifyItem(fromBru));

    expect(fromYml.settings).toEqual(item.settings);
    expect(withoutUids(fromYml.request)).toMatchObject(item.request);
  });

  it('defaults absent fields', () => {
    const parsed = parseBruRequest('meta {\n  name: Bare\n  type: mcp\n}\n');

    expect(parsed.settings).toEqual({ timeout: 30000 });
    expect(parsed.request).toEqual({
      transport: 'http',
      url: '',
      headers: [],
      auth: { mode: 'none' },
      command: '',
      args: [],
      cwd: '',
      env: [],
      body: { mode: 'mcp', mcp: [] },
      vars: { req: [], res: [] },
      docs: ''
    });
  });
});
