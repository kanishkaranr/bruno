import { uuid } from '../../common/index.js';
import {
  fromOpenCollectionHeaders,
  toOpenCollectionHeaders,
  fromOpenCollectionAuth,
  toOpenCollectionAuth,
  fromOpenCollectionVariables,
  toOpenCollectionVariables
} from '../common';
import type { Auth, BrunoItem, BrunoKeyValue } from '../types';
import type { McpRequest as BrunoMcpRequest, McpCall as BrunoMcpCall } from '@usebruno/schema-types/requests/mcp';
import type { Variable } from '@opencollection/types/common/variables';
import type { HttpRequestHeader } from '@opencollection/types/requests/http';

// Mirrors bruno-filestore's formats/yml/items/mcpTypes.ts until @opencollection/types includes MCP;
// a field added there must be added here.
interface OpenCollectionMcpCall {
  title: string;
  selected?: boolean;
  type: BrunoMcpCall['type'];
  name?: string;
  uri?: string;
  arguments?: string;
}

export interface OpenCollectionMcpRequest {
  info?: { name?: string; description?: unknown; type?: 'mcp'; seq?: number; tags?: string[] };
  mcp?: {
    transport?: 'http' | 'stdio';
    url?: string;
    headers?: HttpRequestHeader[];
    auth?: Auth;
    command?: string;
    args?: string[];
    cwd?: string;
    env?: HttpRequestHeader[];
    calls?: OpenCollectionMcpCall[];
  };
  runtime?: { variables?: Variable[] };
  settings?: { timeout?: number | 'inherit' };
  docs?: string;
}

const DEFAULT_TIMEOUT = 30000;

export const fromOpenCollectionMcpItem = (item: OpenCollectionMcpRequest): BrunoItem => {
  const info = item.info || {};
  const mcp = item.mcp || {};

  const request: BrunoMcpRequest = {
    transport: mcp.transport === 'stdio' ? 'stdio' : 'http',
    url: mcp.url || '',
    headers: fromOpenCollectionHeaders(mcp.headers),
    auth: fromOpenCollectionAuth(mcp.auth as Auth),
    command: mcp.command || '',
    args: (mcp.args || []).map((arg) => String(arg ?? '')),
    cwd: mcp.cwd || '',
    env: fromOpenCollectionHeaders(mcp.env),
    body: {
      mode: 'mcp',
      mcp: (mcp.calls || []).map((call) => ({
        uid: uuid(),
        title: call.title || '',
        type: call.type,
        name: call.name || '',
        uri: call.uri || '',
        arguments: call.arguments || '',
        selected: call.selected === true
      }))
    },
    vars: fromOpenCollectionVariables(item.runtime?.variables),
    docs: item.docs || ''
  };

  const brunoItem: BrunoItem = {
    uid: uuid(),
    type: 'mcp-request',
    name: info.name || 'Untitled Request',
    seq: info.seq || 1,
    settings: { timeout: typeof item.settings?.timeout === 'number' ? item.settings.timeout : DEFAULT_TIMEOUT },
    request
  };

  if (info.tags?.length) {
    brunoItem.tags = info.tags;
  }
  if (typeof info.description === 'string' && info.description.trim().length) {
    brunoItem.description = info.description;
  }

  return brunoItem;
};

export const toOpenCollectionMcpItem = (item: BrunoItem): OpenCollectionMcpRequest => {
  const request = item.request as BrunoMcpRequest;
  const headers = toOpenCollectionHeaders(request.headers as BrunoKeyValue[]);
  const auth = toOpenCollectionAuth(request.auth as Parameters<typeof toOpenCollectionAuth>[0]);
  const env = toOpenCollectionHeaders(request.env as BrunoKeyValue[]);
  const variables = toOpenCollectionVariables(request.vars as Parameters<typeof toOpenCollectionVariables>[0]);
  const timeout = (item.settings as { timeout?: number } | null | undefined)?.timeout;

  const calls = (request.body?.mcp || []).map((call): OpenCollectionMcpCall => ({
    title: call.title || '',
    ...(call.selected && { selected: true }),
    type: call.type,
    ...(call.name && { name: call.name }),
    ...(call.uri && { uri: call.uri }),
    ...(call.arguments && { arguments: call.arguments })
  }));

  return {
    info: {
      name: item.name || 'Untitled Request',
      type: 'mcp',
      ...(item.seq && { seq: item.seq }),
      ...(item.tags?.length && { tags: item.tags }),
      ...(item.description && { description: item.description })
    },
    mcp: {
      transport: request.transport || 'http',
      ...(request.url && { url: request.url }),
      ...(headers && { headers }),
      ...(auth && { auth }),
      ...(request.command && { command: request.command }),
      ...(request.args?.length && { args: request.args }),
      ...(request.cwd && { cwd: request.cwd }),
      ...(env && { env }),
      ...(calls.length && { calls })
    },
    ...(variables && { runtime: { variables } }),
    ...(typeof timeout === 'number' && { settings: { timeout } }),
    ...(request.docs && { docs: request.docs })
  };
};
