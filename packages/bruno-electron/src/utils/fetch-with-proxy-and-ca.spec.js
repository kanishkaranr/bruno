jest.mock('electron', () => ({ app: { getVersion: () => '1.0.0' } }));

const http = require('node:http');
const { requestWithAgent } = require('./fetch-with-proxy-and-ca');

describe('requestWithAgent redirects', () => {
  let server;
  let url;

  beforeAll((done) => {
    server = http.createServer((request, response) => {
      response.writeHead(307, { location: '/elsewhere' });
      response.end();
    });
    server.listen(0, '127.0.0.1', () => {
      url = new URL(`http://127.0.0.1:${server.address().port}/mcp`);
      done();
    });
  });

  afterAll((done) => {
    server.close(done);
  });

  it('returns the redirect to a caller that handles redirects itself', async () => {
    const response = await requestWithAgent(url, { method: 'POST', body: '{}', redirect: 'manual' }, new http.Agent());

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('/elsewhere');
  });

  it('refuses to follow a redirect otherwise', async () => {
    await expect(requestWithAgent(url, {}, new http.Agent())).rejects.toThrow('redirected the request');
  });
});
