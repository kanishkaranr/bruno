import type { Item as BrunoItem } from '@usebruno/schema-types/collection/item';
import type { McpRequest as BrunoMcpRequest, McpCall as BrunoMcpCall } from '@usebruno/schema-types/requests/mcp';
import type { McpRequest, McpCall } from './mcpTypes';
import { toBrunoAuth } from '../common/auth';
import { toBrunoHttpHeaders } from '../common/headers';
import { toBrunoVariables } from '../common/variables';
import { uuid, ensureString } from '../../../utils';

const DEFAULT_TIMEOUT = 30000;

const toBrunoCall = (call: McpCall): BrunoMcpCall => ({
  uid: uuid(),
  title: ensureString(call.title),
  type: call.type,
  name: ensureString(call.name),
  uri: ensureString(call.uri),
  arguments: ensureString(call.arguments),
  selected: call.selected === true
});

const parseMcpRequest = (ocRequest: McpRequest): BrunoItem => {
  const info = ocRequest.info;
  const mcp = ocRequest.mcp;

  const brunoRequest: BrunoMcpRequest = {
    transport: mcp?.transport === 'stdio' ? 'stdio' : 'http',
    url: ensureString(mcp?.url),
    headers: toBrunoHttpHeaders(mcp?.headers) || [],
    auth: toBrunoAuth(mcp?.auth),
    command: ensureString(mcp?.command),
    args: (mcp?.args || []).map((arg) => String(arg ?? '')),
    cwd: ensureString(mcp?.cwd),
    env: toBrunoHttpHeaders(mcp?.env) || [],
    body: {
      mode: 'mcp',
      mcp: (mcp?.calls || []).map(toBrunoCall)
    },
    vars: toBrunoVariables(ocRequest.runtime?.variables),
    docs: ensureString(ocRequest.docs)
  };

  const brunoItem: BrunoItem = {
    uid: uuid(),
    type: 'mcp-request',
    seq: info?.seq || 1,
    name: ensureString(info?.name, 'Untitled Request'),
    tags: info?.tags || [],
    request: brunoRequest,
    settings: {
      timeout: typeof ocRequest.settings?.timeout === 'number' ? ocRequest.settings.timeout : DEFAULT_TIMEOUT
    },
    fileContent: null,
    root: null,
    items: [],
    examples: [],
    filename: null,
    pathname: null
  };

  if (info?.description) {
    const description = typeof info.description === 'string' ? info.description : (info.description as any)?.content || '';
    if (description.trim().length) {
      brunoItem.description = description;
    }
  }

  return brunoItem;
};

export default parseMcpRequest;
