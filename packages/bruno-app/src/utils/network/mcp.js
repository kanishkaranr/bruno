// The main process answers every MCP call with `{ success }`, and `error` when it failed.
const invoke = (channel, payload) => window.ipcRenderer.invoke(channel, payload);

export const connectMcpServer = (payload) => invoke('renderer:mcp:connect', payload);

export const approveMcpServer = (payload) => invoke('renderer:mcp:approve', payload);

export const closeMcpConnection = (itemUid) => invoke('renderer:mcp:close', { itemUid });

export const refreshMcpServer = (itemUid) => invoke('renderer:mcp:refresh', { itemUid });

export const callMcpServer = (payload) => invoke('renderer:mcp:call', payload);

export const cancelMcpServerCall = (itemUid, callId) => invoke('renderer:mcp:cancel', { itemUid, callId });
