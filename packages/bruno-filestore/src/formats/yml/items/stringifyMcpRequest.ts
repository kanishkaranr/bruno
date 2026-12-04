import type { Item as BrunoItem } from '@usebruno/schema-types/collection/item';
import type { McpRequest as BrunoMcpRequest, McpCall as BrunoMcpCall } from '@usebruno/schema-types/requests/mcp';
import type { McpRequest, McpRequestDetails, McpCall } from './mcpTypes';
import { stringifyYml } from '../utils';
import { isNonEmptyString } from '../../../utils';
import { toOpenCollectionAuth } from '../common/auth';
import { toOpenCollectionHttpHeaders } from '../common/headers';
import { toOpenCollectionVariables } from '../common/variables';

const toOpenCollectionCall = (call: BrunoMcpCall): McpCall => ({
  title: call.title || '',
  ...(call.selected && { selected: true }),
  type: call.type,
  ...(isNonEmptyString(call.name) && { name: call.name as string }),
  ...(isNonEmptyString(call.uri) && { uri: call.uri as string }),
  // Kept as text: unquoted {{variables}} make it invalid JSON until the request is sent.
  ...(call.arguments && { arguments: call.arguments })
});

const stringifyMcpRequest = (item: BrunoItem): string => {
  try {
    const brunoRequest = item.request as BrunoMcpRequest;
    const ocRequest: McpRequest = {};

    ocRequest.info = {
      name: isNonEmptyString(item.name) ? item.name : 'Untitled Request',
      type: 'mcp',
      ...(item.seq && { seq: item.seq }),
      ...(item.tags?.length && { tags: item.tags }),
      ...(isNonEmptyString(item.description) && { description: item.description as string })
    };

    const mcp: McpRequestDetails = { transport: brunoRequest.transport || 'http' };

    if (isNonEmptyString(brunoRequest.url)) {
      mcp.url = brunoRequest.url;
    }

    const headers = toOpenCollectionHttpHeaders(brunoRequest.headers);
    if (headers) {
      mcp.headers = headers;
    }

    const auth = toOpenCollectionAuth(brunoRequest.auth);
    if (auth) {
      mcp.auth = auth;
    }

    if (isNonEmptyString(brunoRequest.command)) {
      mcp.command = brunoRequest.command as string;
    }
    if (brunoRequest.args?.length) {
      mcp.args = brunoRequest.args;
    }
    if (isNonEmptyString(brunoRequest.cwd)) {
      mcp.cwd = brunoRequest.cwd as string;
    }

    const env = toOpenCollectionHttpHeaders(brunoRequest.env);
    if (env) {
      mcp.env = env;
    }

    if (brunoRequest.body?.mcp?.length) {
      mcp.calls = brunoRequest.body.mcp.map(toOpenCollectionCall);
    }

    ocRequest.mcp = mcp;

    const variables = toOpenCollectionVariables(brunoRequest.vars);
    if (variables) {
      ocRequest.runtime = { variables };
    }

    const timeout = (item.settings as { timeout?: number } | null | undefined)?.timeout;
    if (typeof timeout === 'number') {
      ocRequest.settings = { timeout };
    }

    if (isNonEmptyString(brunoRequest.docs)) {
      ocRequest.docs = brunoRequest.docs as string;
    }

    return stringifyYml(ocRequest);
  } catch (error) {
    console.error('Error stringifying MCP request:', error);
    throw error;
  }
};

export default stringifyMcpRequest;
