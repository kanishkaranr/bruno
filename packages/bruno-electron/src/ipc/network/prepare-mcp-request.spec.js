jest.mock('electron', () => ({ app: { getPath: () => require('node:os').tmpdir(), getVersion: () => '1.0.0' } }));
jest.mock('./mcp-fetch', () => ({ createMcpFetch: jest.fn(() => 'fetch') }));
jest.mock('../../utils/oauth2', () => ({
  getOAuth2TokenUsingPasswordCredentials: jest.fn(),
  getOAuth2TokenUsingClientCredentials: jest.fn(),
  getOAuth2TokenUsingAuthorizationCode: jest.fn()
}));
jest.mock('./cert-utils', () => ({ getCertsAndProxyConfig: jest.fn(async () => ({})) }));

const { createMcpFetch } = require('./mcp-fetch');
const oauth2 = require('../../utils/oauth2');
const { prepareMcpRequest, createMcpInterpolator } = require('./prepare-mcp-request');

const header = (name, value, enabled = true) => ({ uid: name, name, value, enabled });

const makeItem = (request = {}) => ({
  uid: 'item1',
  type: 'mcp-request',
  name: 'Server',
  settings: { timeout: 5000 },
  request: {
    transport: 'http',
    url: 'https://mcp.test/mcp',
    headers: [],
    auth: { mode: 'inherit' },
    body: { mode: 'mcp', mcp: [] },
    vars: { req: [], res: [] },
    ...request
  }
});

const makeCollection = (item, { root = {}, folderRoot } = {}) => ({
  uid: 'col1',
  pathname: '/tmp/col',
  brunoConfig: {},
  root,
  items: folderRoot ? [{ uid: 'folder1', type: 'folder', root: folderRoot, items: [item] }] : [item]
});

const environment = {
  variables: Object.entries({ host: 'mcp.test', token: 'abc', tenant: 'acme' }).map(([name, value]) => ({ name, value, enabled: true }))
};

const prepare = (request, rootOptions) => {
  const item = makeItem(request);
  return prepareMcpRequest(item, makeCollection(item, rootOptions), environment, {});
};

describe('prepareMcpRequest', () => {
  beforeEach(() => jest.clearAllMocks());

  it('builds an HTTP config with the item timeout and the Bruno fetch', async () => {
    const prepared = await prepare();

    expect(prepared).toMatchObject({ itemUid: 'item1', timeout: 5000 });
    expect(prepared.config).toEqual({ transport: 'http', url: 'https://mcp.test/mcp', headers: {}, fetch: 'fetch' });
    expect(createMcpFetch).toHaveBeenCalledWith(expect.objectContaining({ envVars: expect.objectContaining({ host: 'mcp.test' }) }));
  });

  it('fills variables in the URL and headers and drops disabled headers', async () => {
    const { config } = await prepare({
      url: 'https://{{host}}/mcp',
      headers: [header('X-Tenant', '{{tenant}}'), header('X-Off', '1', false)]
    });

    expect(config.url).toBe('https://mcp.test/mcp');
    expect(config.headers).toEqual({ 'X-Tenant': 'acme' });
  });

  it('adds http:// to an address without a scheme', async () => {
    const { config } = await prepare({ url: 'localhost:3000/mcp' });

    expect(config.url).toBe('http://localhost:3000/mcp');
  });

  it('asks for a URL when there is none', async () => {
    await expect(prepare({ url: '' })).rejects.toThrow('Enter a server URL');
  });

  it('uses draft values over saved ones', async () => {
    const item = makeItem({ url: 'https://saved.test' });
    item.draft = { ...item, settings: { timeout: 100 }, request: { ...item.request, url: 'https://draft.test' } };

    const prepared = await prepareMcpRequest(item, makeCollection(item), environment, {});

    expect(prepared.config.url).toBe('https://draft.test');
    expect(prepared.timeout).toBe(100);
  });

  it('merges collection and folder headers with the request', async () => {
    const { config } = await prepare(
      { headers: [header('X-Own', 'own'), header('X-Shared', 'request')] },
      {
        root: { request: { headers: [header('X-Collection', 'c'), header('X-Shared', 'collection')] } },
        folderRoot: { request: { headers: [header('X-Folder', 'f')] } }
      }
    );

    expect(config.headers).toEqual({ 'X-Collection': 'c', 'X-Folder': 'f', 'X-Own': 'own', 'X-Shared': 'request' });
  });

  it('resolves inherited auth from the folder over the collection', async () => {
    const { config } = await prepare({}, {
      root: { request: { auth: { mode: 'bearer', bearer: { token: 'collection' } } } },
      folderRoot: { request: { auth: { mode: 'bearer', bearer: { token: '{{token}}' } } } }
    });

    expect(config.headers.Authorization).toBe('Bearer abc');
  });

  it('sends bearer, basic and API key header auth', async () => {
    const bearer = await prepare({ auth: { mode: 'bearer', bearer: { token: '{{token}}' } } });
    const basic = await prepare({ auth: { mode: 'basic', basic: { username: '{{tenant}}', password: 'p' } } });
    const apiKey = await prepare({ auth: { mode: 'apikey', apikey: { key: 'X-Key', value: '{{token}}', placement: 'header' } } });

    expect(bearer.config.headers.Authorization).toBe('Bearer abc');
    expect(basic.config.headers.Authorization).toBe(`Basic ${Buffer.from('acme:p').toString('base64')}`);
    expect(apiKey.config.headers['X-Key']).toBe('abc');
  });

  it('puts an API key from collection variables into the query', async () => {
    const root = {
      request: {
        vars: { req: [{ name: 'key', value: 'from-collection', enabled: true }] }
      }
    };
    const { config } = await prepare(
      { url: 'https://{{host}}/mcp', auth: { mode: 'apikey', apikey: { key: 'k', value: '{{key}}', placement: 'queryparams' } } },
      { root }
    );

    expect(config.url).toBe('https://mcp.test/mcp?k=from-collection');
  });

  it.each([
    ['header', { Authorization: 'Bearer tok' }, 'https://mcp.test/mcp'],
    ['url', {}, 'https://mcp.test/mcp?access_token=tok']
  ])('places an OAuth 2.0 token in the %s', async (tokenPlacement, headers, url) => {
    oauth2.getOAuth2TokenUsingClientCredentials.mockResolvedValue({ credentials: { access_token: 'tok' }, credentialsId: 'c' });

    const prepared = await prepare({
      url: 'https://{{host}}/mcp',
      auth: {
        mode: 'oauth2',
        oauth2: {
          grantType: 'client_credentials',
          accessTokenUrl: 'https://auth.test/token',
          tokenPlacement,
          tokenHeaderPrefix: 'Bearer',
          tokenQueryKey: 'access_token'
        }
      }
    });

    expect(prepared.config.headers).toEqual(headers);
    expect(prepared.config.url).toBe(url);
    expect(prepared.oauth2Credentials).toMatchObject({ credentialsId: 'c', collectionUid: 'col1' });
  });

  it.each(['awsv4', 'digest', 'ntlm', 'wsse', 'oauth1', 'akamai-edgegrid'])('refuses %s auth', async (mode) => {
    await expect(prepare({ auth: { mode } })).rejects.toThrow(`${mode} auth is not supported for MCP`);
  });

  it('refuses an unsupported mode inherited from the collection', async () => {
    await expect(prepare({}, { root: { request: { auth: { mode: 'digest', digest: {} } } } }))
      .rejects.toThrow('digest auth is not supported for MCP');
  });

  it('refuses the OAuth 2.0 implicit grant', async () => {
    await expect(prepare({ auth: { mode: 'oauth2', oauth2: { grantType: 'implicit' } } }))
      .rejects.toThrow('oauth2 implicit grant is not supported for MCP');
  });

  it('refuses stdio servers', async () => {
    await expect(prepare({ transport: 'stdio', command: 'server' })).rejects.toThrow('stdio servers are not supported yet');
    expect(createMcpFetch).not.toHaveBeenCalled();
  });

  it('fills variables in a resource address', () => {
    const item = makeItem();
    const interpolate = createMcpInterpolator(item, makeCollection(item), environment, { id: '7' });

    expect(interpolate('notes://{{tenant}}/{{id}}')).toBe('notes://acme/7');
  });
});
