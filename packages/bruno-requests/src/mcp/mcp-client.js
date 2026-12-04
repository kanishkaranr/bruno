import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { tapTransport } from './message-tap';
import { toMcpError } from './mcp-error';

const DEFAULT_TIMEOUT = 30000;
const CLIENT_INFO = { name: 'bruno', version: '1.0.0' };

const createTransport = ({ url, headers, fetch }) =>
  new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers }, fetch });

/**
 * Connections to MCP servers, one per request item.
 * `emit(channel, itemUid, collectionUid, payload)` receives status and traffic events.
 */
class McpClient {
  #connections = new Map();

  constructor(emit) {
    this.emit = emit;
  }

  async connect({ itemUid, collectionUid, config, timeout = DEFAULT_TIMEOUT }) {
    await this.close(itemUid);
    this.#status(itemUid, collectionUid, 'connecting');

    const client = new Client(CLIENT_INFO, {
      versionNegotiation: { mode: 'auto' },
      // Bruno cannot answer a server's request for more input, so the result is returned as received.
      inputRequired: { autoFulfill: false }
    });
    const connection = { client, collectionUid, timeout, pending: new Map(), ready: false };
    this.#connections.set(itemUid, connection);

    try {
      connection.transport = createTransport(config);
      tapTransport(connection.transport, (entry) => this.emit('main:mcp:message', itemUid, collectionUid, entry));
      await client.connect(connection.transport, { timeout });
    } catch (error) {
      const details = toMcpError(error);
      // A newer connect or a close may already own this item.
      if (this.#connections.get(itemUid) === connection) {
        this.#connections.delete(itemUid);
        this.#status(itemUid, collectionUid, 'error', details);
      }
      await client.close().catch(() => {});
      throw details;
    }

    connection.ready = true;
    client.onclose = () => this.#drop(itemUid, connection);
    this.#status(itemUid, collectionUid, 'connected');

    return {
      era: client.getProtocolEra(),
      protocolVersion: client.getNegotiatedProtocolVersion(),
      serverInfo: client.getServerVersion(),
      capabilities: client.getServerCapabilities(),
      instructions: client.getInstructions()
    };
  }

  async list(itemUid) {
    const { client, timeout } = this.#get(itemUid);
    const capabilities = client.getServerCapabilities() || {};
    const fetchList = async (capability, method, key) => {
      if (!capabilities[capability]) return [];
      return (await client[method](undefined, { timeout }))[key];
    };

    try {
      const [tools, resources, resourceTemplates, prompts] = await Promise.all([
        fetchList('tools', 'listTools', 'tools'),
        fetchList('resources', 'listResources', 'resources'),
        fetchList('resources', 'listResourceTemplates', 'resourceTemplates'),
        fetchList('prompts', 'listPrompts', 'prompts')
      ]);
      return { tools, resources, resourceTemplates, prompts };
    } catch (error) {
      throw toMcpError(error);
    }
  }

  callTool(itemUid, { name, arguments: args }, options) {
    return this.#call(itemUid, options, (client, requestOptions) =>
      client.callTool({ name, arguments: args }, requestOptions)
    );
  }

  cancel(itemUid, callId) {
    this.#connections.get(itemUid)?.pending.get(callId)?.abort(new Error('Cancelled by user'));
  }

  isConnected(itemUid) {
    return Boolean(this.#connections.get(itemUid)?.ready);
  }

  getActiveItemUids() {
    return [...this.#connections.keys()].filter((itemUid) => this.isConnected(itemUid));
  }

  async close(itemUid) {
    const connection = this.#connections.get(itemUid);
    if (!connection) return;
    this.#forget(itemUid, connection);

    // Servers may refuse or ignore session termination; closing must not depend on it.
    await connection.transport?.terminateSession?.().catch(() => {});
    await connection.client.close().catch(() => {});
  }

  async closeForCollection(collectionUid) {
    const itemUids = [...this.#connections]
      .filter(([, connection]) => connection.collectionUid === collectionUid)
      .map(([itemUid]) => itemUid);
    await Promise.all(itemUids.map((itemUid) => this.close(itemUid)));
  }

  async closeAll() {
    await Promise.all([...this.#connections.keys()].map((itemUid) => this.close(itemUid)));
  }

  async #call(itemUid, { callId, timeout } = {}, run) {
    const connection = this.#get(itemUid);
    const controller = new AbortController();
    connection.pending.set(callId, controller);
    const startedAt = Date.now();

    try {
      const result = await run(connection.client, {
        signal: controller.signal,
        timeout: timeout ?? connection.timeout,
        allowInputRequired: true
      });
      return { result, durationMs: Date.now() - startedAt };
    } catch (error) {
      throw toMcpError(error);
    } finally {
      connection.pending.delete(callId);
    }
  }

  #get(itemUid) {
    const connection = this.#connections.get(itemUid);
    if (!connection?.ready) throw { message: 'Not connected' };
    return connection;
  }

  #forget(itemUid, connection) {
    this.#connections.delete(itemUid);
    connection.pending.forEach((controller) => controller.abort(new Error('Connection closed')));
    if (connection.ready) {
      connection.ready = false;
      this.#status(itemUid, connection.collectionUid, 'disconnected');
    }
  }

  #drop(itemUid, connection) {
    if (this.#connections.get(itemUid) === connection) {
      this.#forget(itemUid, connection);
    }
  }

  #status(itemUid, collectionUid, status, error) {
    this.emit('main:mcp:status', itemUid, collectionUid, error ? { status, error } : { status });
  }
}

export { McpClient };
