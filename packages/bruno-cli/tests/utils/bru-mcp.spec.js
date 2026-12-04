const { describe, it, expect, beforeEach, afterEach } = require('@jest/globals');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCollectionJsonFromPathname } = require('../../src/utils/collection');

const BRU_BIN = path.join(__dirname, '../../bin/bru.js');

const MCP_BRU = `meta {
  name: Orders server
  type: mcp
  seq: 1
}

mcp {
  transport: http
  url: https://mcp.test/mcp
}
`;

describe('MCP requests in the CLI', () => {
  let collectionPath;

  beforeEach(() => {
    collectionPath = fs.mkdtempSync(path.join(os.tmpdir(), 'bru-mcp-'));
    fs.writeFileSync(path.join(collectionPath, 'bruno.json'), JSON.stringify({ version: '1', name: 'mcp', type: 'collection' }));
    fs.writeFileSync(path.join(collectionPath, 'orders.bru'), MCP_BRU);
  });

  afterEach(() => {
    fs.rmSync(collectionPath, { recursive: true, force: true });
  });

  it('are loaded as mcp-request items, not HTTP', () => {
    const [item] = createCollectionJsonFromPathname(collectionPath).items;

    expect(item.type).toBe('mcp-request');
    expect(item.request.url).toBe('https://mcp.test/mcp');
  });

  it('are skipped by bru run with a message that names them', () => {
    const output = execFileSync(process.execPath, [BRU_BIN, 'run'], { cwd: collectionPath, encoding: 'utf8' });

    expect(output).toContain('WebSocket, gRPC and MCP requests are not supported in CLI');
  }, 30000);
});
