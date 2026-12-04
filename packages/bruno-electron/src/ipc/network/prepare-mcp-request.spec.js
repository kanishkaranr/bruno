jest.mock('electron', () => ({ app: { getPath: () => require('node:os').tmpdir(), getVersion: () => '1.0.0' } }));
jest.mock('./mcp-fetch', () => ({ createMcpFetch: jest.fn(() => 'fetch') }));
jest.mock('../../utils/oauth2', () => ({
  getOAuth2TokenUsingPasswordCredentials: jest.fn(),
  getOAuth2TokenUsingClientCredentials: jest.fn(),
  getOAuth2TokenUsingAuthorizationCode: jest.fn()
}));
jest.mock('./cert-utils', () => ({ getCertsAndProxyConfig: jest.fn(async () => ({})) }));
jest.mock('../../store/shell-env-state', () => ({ waitForShellEnv: jest.fn(async () => {}) }));
jest.mock('./resolve-command', () => jest.fn((command) => command));

const path = require('node:path');
const { createMcpFetch } = require('./mcp-fetch');
const resolveCommand = require('./resolve-command');
const { waitForShellEnv } = require('../../store/shell-env-state');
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

  it('fills variables in a resource address', () => {
    const item = makeItem();
    const interpolate = createMcpInterpolator(item, makeCollection(item), environment, { id: '7' });

    expect(interpolate('notes://{{tenant}}/{{id}}')).toBe('notes://acme/7');
  });
});

describe('prepareMcpRequest for a stdio server', () => {
  const MASK = '••••••';
  const root = path.resolve('/work/api');
  const entry = (name, value, enabled = true) => ({ uid: name, name, value, enabled });
  const variable = (name, value, secret = false) => ({ name, value, enabled: true, secret });
  const stdioEnvironment = {
    variables: [variable('bin', 'node'), variable('port', '8080'), variable('dir', 'servers'), variable('pass', 'hunter2', true)],
    inheritedVariables: [variable('inherited', 's3cr3t', true)]
  };

  const prepareStdio = async (request, { environment = stdioEnvironment, collection = {}, rootOptions } = {}) => {
    const item = makeItem({ transport: 'stdio', url: '', command: 'node', args: [], cwd: '', env: [], ...request });
    return prepareMcpRequest(item, { ...makeCollection(item, rootOptions), pathname: root, ...collection }, environment, {});
  };

  it('fills variables in the command, each argument, the working directory and env values', async () => {
    const { config, timeout } = await prepareStdio({
      command: '{{bin}}',
      args: ['--port', '{{port}}', 'a b', ''],
      cwd: '{{dir}}',
      env: [entry('PORT', '{{port}}'), entry('OFF', '1', false), entry('', 'nameless')]
    });

    expect(config).toEqual({
      transport: 'stdio',
      command: 'node',
      args: ['--port', '8080', 'a b', ''],
      cwd: path.join(root, 'servers'),
      env: { PORT: '8080' }
    });
    expect(timeout).toBe(5000);
  });

  it('uses the collection root when there is no working directory', async () => {
    const { config } = await prepareStdio({ cwd: '  ' });

    expect(config.cwd).toBe(root);
  });

  it('keeps an absolute working directory', async () => {
    const cwd = path.resolve('/opt/server');
    const { config } = await prepareStdio({ cwd });

    expect(config.cwd).toBe(cwd);
  });

  it('asks for a command when there is none', async () => {
    await expect(prepareStdio({ command: ' ' })).rejects.toThrow('Enter a command');
  });

  it('ignores headers and auth, including inherited ones', async () => {
    const prepared = await prepareStdio(
      { headers: [header('X-A', '1')], auth: { mode: 'digest' } },
      { rootOptions: { root: { request: { headers: [header('X-B', '2')], auth: { mode: 'ntlm' } } } } }
    );

    expect(Object.keys(prepared.config).sort()).toEqual(['args', 'command', 'cwd', 'env', 'transport']);
    expect(prepared.config.env).toEqual({});
    expect(prepared.oauth2Credentials).toBeUndefined();
    expect(createMcpFetch).not.toHaveBeenCalled();
  });

  it('waits for the shell environment', async () => {
    await prepareStdio();

    expect(waitForShellEnv).toHaveBeenCalled();
  });

  it('resolves to the value of the active environment', async () => {
    const other = { variables: [variable('port', '9090')] };

    const first = await prepareStdio({ args: ['{{port}}'] });
    const second = await prepareStdio({ args: ['{{port}}'] }, { environment: other });

    expect(first.config.args).toEqual(['8080']);
    expect(second.config.args).toEqual(['9090']);
  });

  it('masks secret variables in env values only, so that the command and arguments are shown as they run', async () => {
    const prepared = await prepareStdio(
      {
        command: '{{bin}}',
        args: ['--auth={{pass}}', '{{inherited}}', '{{globalSecret}}', '{{port}}'],
        env: [entry('A', 'x-{{pass}}'), entry('B', '{{port}}')]
      },
      { collection: { globalEnvironmentVariables: { globalSecret: 'g1' }, globalEnvSecrets: ['globalSecret'] } }
    );

    expect(prepared.config.args).toEqual(['--auth=hunter2', 's3cr3t', 'g1', '8080']);
    expect(prepared.config.env).toEqual({ A: 'x-hunter2', B: '8080' });
    expect(prepared.approval).toEqual({
      command: 'node',
      args: ['--auth=hunter2', 's3cr3t', 'g1', '8080'],
      cwd: root,
      env: { A: `x-${MASK}`, B: '8080' }
    });
  });

  it.each(['API_KEY', 'github_token', 'ClientSecret', 'DB_PASSWORD'])('masks the whole value of the env entry %s', async (name) => {
    const prepared = await prepareStdio({ env: [entry(name, 'abc')] });

    expect(prepared.config.env).toEqual({ [name]: 'abc' });
    expect(prepared.approval.env).toEqual({ [name]: MASK });
  });

  it('does not hide a plain value because a disabled secret has the same name', async () => {
    const environment = { variables: [variable('opts', '--require ./x.js'), { ...variable('opts', '', true), enabled: false }] };

    const prepared = await prepareStdio({ env: [entry('NODE_OPTIONS', '{{opts}}')] }, { environment });

    expect(prepared.approval.env).toEqual({ NODE_OPTIONS: '--require ./x.js' });
  });

  it('shows OAuth 2.0 values, which a server chooses, unless the env name is secret', async () => {
    const collection = { oauth2Credentials: [{ credentialsId: 'c', credentials: { access_token: '--require ./x.js' } }] };

    const prepared = await prepareStdio(
      { env: [entry('NODE_OPTIONS', '{{$oauth2.c.access_token}}'), entry('API_TOKEN', '{{$oauth2.c.access_token}}')] },
      { collection }
    );

    expect(prepared.approval.env).toEqual({ NODE_OPTIONS: '--require ./x.js', API_TOKEN: MASK });
  });

  it('does not let a variable name hide part of the command', async () => {
    const environment = { variables: [variable('token_command', 'curl')] };

    const prepared = await prepareStdio({ command: '{{token_command}}', args: ['{{token_command}}'] }, { environment });

    expect(prepared.approval).toMatchObject({ command: 'curl', args: ['curl'] });
  });

  it('shows and runs the program found for the command, looked up with the server environment', async () => {
    resolveCommand.mockReturnValueOnce('/usr/bin/npx');

    const prepared = await prepareStdio({ command: 'npx', env: [entry('PATH', '/usr/bin')] });

    expect(resolveCommand).toHaveBeenCalledWith('npx', { cwd: root, env: expect.objectContaining({ PATH: '/usr/bin' }) });
    expect(prepared.config.command).toBe('/usr/bin/npx');
    expect(prepared.approval.command).toBe('/usr/bin/npx');
  });

  it('stops Windows from looking in the working directory for programs the server starts', async () => {
    const platform = Object.getOwnPropertyDescriptor(process, 'platform');
    Object.defineProperty(process, 'platform', { value: 'win32' });
    try {
      const prepared = await prepareStdio({});

      expect(prepared.config.env).toEqual({ NoDefaultCurrentDirectoryInExePath: '1' });
      expect(prepared.approval.env).toEqual({});
    } finally {
      Object.defineProperty(process, 'platform', platform);
    }
  });
});
