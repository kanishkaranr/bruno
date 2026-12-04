// The main process answers every MCP call with `{ success }`, and `error` when it failed.
const invoke = (channel, payload) => window.ipcRenderer.invoke(channel, payload);

export const connectMcpServer = (payload) => invoke('renderer:mcp:connect', payload);

export const closeMcpConnection = (itemUid) => invoke('renderer:mcp:close', { itemUid });
