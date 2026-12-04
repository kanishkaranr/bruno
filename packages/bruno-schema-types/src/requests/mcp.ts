import type { UID, KeyValue, Variables, Auth, HTTPScripts } from '../common';

export type McpTransport = 'http' | 'stdio';

export interface McpCall {
  uid: UID;
  title: string;
  type: 'tool' | 'resource' | 'prompt';
  name?: string | null;
  uri?: string | null;
  arguments?: string | null;
  selected?: boolean | null;
}

export interface McpRequestBody {
  mode: 'mcp';
  mcp?: McpCall[] | null;
}

export interface McpRequest {
  transport?: McpTransport | null;
  url: string;
  headers: KeyValue[];
  auth?: Auth | null;
  command?: string | null;
  args?: string[] | null;
  cwd?: string | null;
  env?: KeyValue[] | null;
  body: McpRequestBody;
  vars?: {
    req: Variables;
    res: Variables;
  } | null;
  // Never set for MCP requests; declared because shared code reads them from any Request.
  script?: HTTPScripts | null;
  tests?: string | null;
  docs?: string | null;
}
