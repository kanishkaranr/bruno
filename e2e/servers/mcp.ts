import http from 'node:http';
import type { AddressInfo } from 'node:net';

const { handleMessage } = require('../../packages/bruno-requests/src/mcp/test-support/legacy-server');

const tools = [
  {
    name: 'echo',
    description: 'Echo text',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'What to say' } }, required: ['text'] }
  },
  { name: 'fail', description: 'Always fails', inputSchema: { type: 'object', properties: {} } }
];

const reply = (message: any) => {
  if (message.method === 'tools/list') {
    return { jsonrpc: '2.0', id: message.id, result: { tools } };
  }
  if (message.method === 'tools/call' && message.params.name === 'fail') {
    return { jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: 'nope' }], isError: true } };
  }
  return handleMessage(message);
};

/** A pre-2026 MCP server over Streamable HTTP, with the tools `echo` and `fail`. */
export const startMcpServer = async () => {
  const methods: string[] = [];
  const server = http.createServer((req, res) => {
    if (req.method !== 'POST') {
      res.writeHead(405).end();
      return;
    }
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const message = JSON.parse(body);
      methods.push(message.method);
      const answer = reply(message);
      if (!answer) {
        res.writeHead(202).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`,
    methods,
    close: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    }
  };
};

export type McpTestServer = Awaited<ReturnType<typeof startMcpServer>>;
