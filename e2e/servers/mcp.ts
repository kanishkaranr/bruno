import http from 'node:http';
import type { AddressInfo } from 'node:net';

const { handleMessage } = require('../../packages/bruno-requests/src/mcp/test-support/legacy-server');

const tools = [
  {
    name: 'echo',
    description: 'Echo text',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'What to say' } }, required: ['text'] }
  },
  { name: 'fail', description: 'Always fails', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'count',
    description: 'Replies with a total that breaks its own output schema',
    inputSchema: { type: 'object', properties: {} },
    outputSchema: { type: 'object', properties: { total: { type: 'number' } }, required: ['total'] }
  },
  {
    name: 'survey',
    description: 'A form longer than the window',
    inputSchema: {
      type: 'object',
      properties: Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`q${index + 1}`, { type: 'string' }]))
    }
  }
];

const resources = [{ uri: 'notes://one', name: 'First note' }];
const resourceTemplates = [{ uriTemplate: 'notes://by-id/{id}', name: 'Note by id' }];
const prompts = [{ name: 'greet', description: 'Say hello', arguments: [{ name: 'name', required: true }] }];

const results: Record<string, (params: any) => object> = {
  'tools/list': () => ({ tools }),
  'resources/list': () => ({ resources }),
  'resources/templates/list': () => ({ resourceTemplates }),
  'resources/read': ({ uri }) => ({ contents: [{ uri, mimeType: 'text/plain', text: `contents of ${uri}` }] }),
  'prompts/list': () => ({ prompts }),
  'prompts/get': ({ arguments: args }) => ({
    messages: [{ role: 'user', content: { type: 'text', text: `Say hello to ${args.name}` } }]
  })
};

const reply = (message: any) => {
  if (results[message.method]) {
    return { jsonrpc: '2.0', id: message.id, result: results[message.method](message.params) };
  }
  if (message.method === 'initialize') {
    const answer = handleMessage(message);
    answer.result.capabilities = { tools: {}, resources: {}, prompts: {} };
    return answer;
  }
  if (message.method === 'tools/call' && message.params.name === 'fail') {
    return { jsonrpc: '2.0', id: message.id, result: { content: [{ type: 'text', text: 'nope' }], isError: true } };
  }
  if (message.method === 'tools/call' && message.params.name === 'count') {
    return { jsonrpc: '2.0', id: message.id, result: { content: [], structuredContent: { total: 'three' } } };
  }
  return handleMessage(message);
};

/** A pre-2026 MCP server over Streamable HTTP, with a couple of tools, resources and prompts. */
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
