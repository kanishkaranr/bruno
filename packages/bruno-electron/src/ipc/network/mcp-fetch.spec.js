jest.mock('electron', () => ({ app: { getVersion: () => '1.0.0' } }));
jest.mock('../../utils/fetch-with-proxy-and-ca', () => ({ requestWithAgent: jest.fn(async () => 'agent response') }));
jest.mock('./cert-utils', () => ({ buildCertsAndProxyConfig: jest.fn() }));
jest.mock('../../store/preferences', () => ({
  preferencesUtil: { shouldVerifyTls: jest.fn(), shouldUseCustomCaCertificate: jest.fn() }
}));

const path = require('node:path');
const { requestWithAgent } = require('../../utils/fetch-with-proxy-and-ca');
const { buildCertsAndProxyConfig } = require('./cert-utils');
const { preferencesUtil } = require('../../store/preferences');
const { createMcpFetch } = require('./mcp-fetch');

const certsConfig = ({ options, ...rest } = {}) => ({
  collectionPath: '/tmp',
  options: {
    noproxy: false,
    shouldVerifyTls: true,
    shouldUseCustomCaCertificate: false,
    shouldKeepDefaultCaCertificates: true,
    cacheSslSession: true,
    ...options
  },
  clientCertificates: { certs: [] },
  collectionLevelProxy: { inherit: true },
  appLevelProxyConfig: { disabled: true },
  ...rest
});

describe('createMcpFetch', () => {
  const originalFetch = global.fetch;
  const init = { method: 'POST', body: '{}' };
  const mcpFetch = () => createMcpFetch({ collection: { uid: 'col1', pathname: '/tmp' }, request: {} });

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn(async () => 'global response');
    preferencesUtil.shouldVerifyTls.mockReturnValue(true);
    preferencesUtil.shouldUseCustomCaCertificate.mockReturnValue(false);
    buildCertsAndProxyConfig.mockResolvedValue(certsConfig());
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it.each(['http://mcp.test/mcp', 'https://mcp.test/mcp'])('uses fetch when nothing is configured: %s', async (url) => {
    await expect(mcpFetch()(url, init)).resolves.toBe('global response');
    expect(global.fetch).toHaveBeenCalledWith(url, init);
    expect(requestWithAgent).not.toHaveBeenCalled();
  });

  it('goes through a collection proxy', async () => {
    buildCertsAndProxyConfig.mockResolvedValue(certsConfig({
      collectionLevelProxy: { inherit: false, config: { protocol: 'http', hostname: 'proxy.test', port: 8080 } }
    }));

    await expect(mcpFetch()('http://mcp.test/mcp', init)).resolves.toBe('agent response');
    const [url, sentInit, agent] = requestWithAgent.mock.calls[0];
    expect(url.href).toBe('http://mcp.test/mcp');
    expect(sentInit).toBe(init);
    expect(agent.proxy.host).toBe('proxy.test:8080');
  });

  it('uses its own agent when TLS verification is off', async () => {
    preferencesUtil.shouldVerifyTls.mockReturnValue(false);
    buildCertsAndProxyConfig.mockResolvedValue(certsConfig({ options: { shouldVerifyTls: false } }));

    await mcpFetch()('https://mcp.test/mcp', init);

    expect(requestWithAgent.mock.calls[0][2].options.rejectUnauthorized).toBe(false);
  });

  it('uses its own agent with a custom CA certificate', async () => {
    preferencesUtil.shouldUseCustomCaCertificate.mockReturnValue(true);

    await mcpFetch()('https://mcp.test/mcp', init);

    expect(requestWithAgent).toHaveBeenCalled();
  });

  it('presents a client certificate configured for the host', async () => {
    // A throwaway key pair used by the e2e suite.
    const certificates = path.resolve(__dirname, '../../../../../e2e/tests/request/post-quantum-key-exchange/certs');
    buildCertsAndProxyConfig.mockResolvedValue(certsConfig({
      collectionPath: certificates,
      clientCertificates: {
        certs: [{ domain: 'mcp.test', type: 'cert', certFilePath: 'localhost.crt', keyFilePath: 'localhost.key' }]
      }
    }));

    await mcpFetch()('https://mcp.test/mcp', init);

    expect(requestWithAgent).toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('gives every request a fresh agent, which is destroyed after use', async () => {
    preferencesUtil.shouldUseCustomCaCertificate.mockReturnValue(true);
    const fetchWithAgent = mcpFetch();

    await fetchWithAgent('https://mcp.test/mcp', init);
    await fetchWithAgent('https://mcp.test/mcp', init);

    expect(requestWithAgent.mock.calls[0][2]).not.toBe(requestWithAgent.mock.calls[1][2]);
  });
});
