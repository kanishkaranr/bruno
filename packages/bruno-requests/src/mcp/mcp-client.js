import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { tapTransport } from './message-tap';
import { toMcpError } from './mcp-error';

const DEFAULT_TIMEOUT = 30000;
const CLIENT_INFO = { name: 'bruno', version: '1.0.0' };

const MAX_STDERR_CHARS = 100000;
const SESSION_END_TIMEOUT = 2000;
const METHOD_NOT_FOUND = -32601;

const createHttpTransport = ({ url, headers, fetch }) =>
  new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers }, fetch });

// Keeps the tail of stderr and the exit code, so a crashed server can be explained.
const createStdioTransport = ({ command, args, cwd, env }, connection, onStderr) => {
  const transport = new StdioClientTransport({ command, args, cwd, env, stderr: 'pipe' });

  transport.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    connection.stderr = (connection.stderr + text).slice(-MAX_STDERR_CHARS);
    onStderr(text);
  });

  // Patched on the instance for the same reason as tapTransport. The SDK discards the exit code,
  // so it is read from its child process.
  const start = transport.start.bind(transport);
  transport.start = async () => {
    await start();
    transport._process?.once('exit', (code) => {
      connection.exitCode = code ?? undefined;
    });
  };

  return transport;
};

const toConnectionError = (error, { exitCode, stderr }) => ({
  ...toMcpError(error),
  ...(exitCode !== undefined && { exitCode }),
  ...(stderr && { stderr })
});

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
      inputRequired: { autoFulfill: false },
      listChanged: this.#listChangedHandlers(itemUid, collectionUid)
    });
    const connection = { client, collectionUid, timeout, pending: new Map(), ready: false, stderr: '' };
    this.#connections.set(itemUid, connection);

    try {
      connection.transport = config.transport === 'stdio'
        ? createStdioTransport(config, connection, (text) => this.emit('main:mcp:log', itemUid, collectionUid, { text }))
        : createHttpTransport(config);
      tapTransport(connection.transport, (entry) => this.emit('main:mcp:message', itemUid, collectionUid, entry));
      await client.connect(connection.transport, { timeout });
    } catch (error) {
      const details = toConnectionError(error, connection);
      // A newer connect or a close may already own this item.
      if (this.#connections.get(itemUid) === connection) {
        this.#connections.delete(itemUid);
        this.#status(itemUid, collectionUid, 'error', details);
      }
      await client.close().catch(() => {});
      throw details;
    }

    if (this.#connections.get(itemUid) !== connection) {
      await client.close().catch(() => {});
      throw { message: 'Connection closed' };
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

  /**
   * Everything the server offers. A list that fails is left empty and described in `errors`.
   */
  async list(itemUid) {
    const { client, timeout } = this.#get(itemUid);
    const capabilities = client.getServerCapabilities() || {};
    const errors = [];
    const fetchList = async (capability, method, kind) => {
      if (!capabilities[capability]) return [];
      try {
        return (await client[method](undefined, { timeout, cacheMode: 'bypass' }))[kind];
      } catch (error) {
        // A server may advertise resources without implementing templates, for example.
        if (error?.code !== METHOD_NOT_FOUND) errors.push({ kind, ...toMcpError(error) });
        return [];
      }
    };

    const [tools, resources, resourceTemplates, prompts] = await Promise.all([
      fetchList('tools', 'listTools', 'tools'),
      fetchList('resources', 'listResources', 'resources'),
      fetchList('resources', 'listResourceTemplates', 'resourceTemplates'),
      fetchList('prompts', 'listPrompts', 'prompts')
    ]);
    return { tools, resources, resourceTemplates, prompts, ...(errors.length && { errors }) };
  }

  callTool(itemUid, { name, arguments: args }, options) {
    return this.#call(itemUid, options, (client, requestOptions) =>
      client.callTool({ name, arguments: args }, requestOptions)
    );
  }

  readResource(itemUid, { uri }, options) {
    return this.#call(itemUid, options, (client, requestOptions) =>
      client.readResource({ uri }, { ...requestOptions, cacheMode: 'bypass' })
    );
  }

  getPrompt(itemUid, { name, arguments: args }, options) {
    return this.#call(itemUid, options, (client, requestOptions) =>
      client.getPrompt({ name, arguments: args }, requestOptions)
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
    let timer;
    await Promise.race([
      connection.transport?.terminateSession?.().catch(() => {}),
      new Promise((resolve) => {
        timer = setTimeout(resolve, SESSION_END_TIMEOUT);
      })
    ]);
    clearTimeout(timer);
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
      throw toConnectionError(error, connection);
    } finally {
      connection.pending.delete(callId);
    }
  }

  // The SDK only listens for the kinds the server says can change.
  #listChangedHandlers(itemUid, collectionUid) {
    return Object.fromEntries(['tools', 'resources', 'prompts'].map((kind) => [
      kind,
      { autoRefresh: false, onChanged: () => this.emit('main:mcp:list-changed', itemUid, collectionUid, { kind }) }
    ]));
  }

  #get(itemUid) {
    const connection = this.#connections.get(itemUid);
    if (!connection?.ready) throw { message: 'Not connected' };
    return connection;
  }

  #forget(itemUid, connection) {
    this.#connections.delete(itemUid);
    connection.pending.forEach((controller) => controller.abort(new Error('Connection closed')));
    connection.ready = false;
    this.#status(itemUid, connection.collectionUid, 'disconnected');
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
