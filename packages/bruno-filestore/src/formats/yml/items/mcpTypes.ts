// Local copy of the OpenCollection MCP request types, until a release of @opencollection/types includes them.
import type { Auth } from '@opencollection/types/common/auth';
import type { Description } from '@opencollection/types/common/description';
import type { Tag } from '@opencollection/types/common/tags';
import type { Variable } from '@opencollection/types/common/variables';
import type { HttpRequestHeader } from '@opencollection/types/requests/http';

export interface McpCall {
  title: string;
  selected?: boolean;
  type: 'tool' | 'resource' | 'prompt';
  name?: string;
  uri?: string;
  arguments?: string;
}

export interface McpRequestDetails {
  transport?: 'http' | 'stdio';
  url?: string;
  headers?: HttpRequestHeader[];
  auth?: Auth;
  command?: string;
  args?: string[];
  cwd?: string;
  env?: { name: string; value: string; disabled?: boolean }[];
  calls?: McpCall[];
}

export interface McpRequest {
  info?: { name?: string; description?: Description; type?: 'mcp'; seq?: number; tags?: Tag[] };
  mcp?: McpRequestDetails;
  runtime?: { variables?: Variable[] };
  settings?: { timeout?: number | 'inherit' };
  docs?: string;
}
