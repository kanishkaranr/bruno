const { ipcMain, app } = require('electron');
const { McpClient, toMcpError } = require('@usebruno/requests');
const { prepareMcpRequest, createMcpInterpolator, getMcpTimeout } = require('./prepare-mcp-request');
const interpolateMcpArguments = require('./interpolate-mcp-arguments');

let mcpClient;

// The renderer gets failures as results, so that the server's details survive IPC.
const toResult = async (run) => {
  try {
    return { success: true, ...(await run()) };
  } catch (error) {
    return { success: false, error: toMcpError(error) };
  }
};

const shareOauth2Credentials = (sendEvent, { itemUid, oauth2Credentials }, collectionUid) => {
  if (!oauth2Credentials) return;
  const { credentials, url, credentialsId, folderUid, debugInfo } = oauth2Credentials;

  sendEvent('main:credentials-update', {
    credentials,
    url,
    collectionUid,
    credentialsId,
    ...(folderUid ? { folderUid } : { itemUid }),
    debugInfo
  });
};

const connectMcp = (sendEvent) => (event, { item, collection, environment, runtimeVariables }) => toResult(async () => {
  const prepared = await prepareMcpRequest(item, collection, environment, runtimeVariables);
  shareOauth2Credentials(sendEvent, prepared, collection.uid);

  const { itemUid, config, timeout } = prepared;
  const session = await mcpClient.connect({ itemUid, collectionUid: collection.uid, config, timeout });
  return { session, lists: await mcpClient.list(itemUid) };
});

const refreshMcp = (event, { itemUid }) => toResult(async () => ({ lists: await mcpClient.list(itemUid) }));

const callMcp = (event, { item, collection, environment, runtimeVariables, call, callId }) => toResult(async () => {
  if (!mcpClient.isConnected(item.uid)) throw new Error('Not connected');

  const interpolate = createMcpInterpolator(item, collection, environment, runtimeVariables);
  const options = { callId, timeout: getMcpTimeout(item) };

  if (call.type === 'resource') {
    return mcpClient.readResource(item.uid, { uri: interpolate(call.uri) }, options);
  }

  const args = interpolateMcpArguments(call.arguments, interpolate);

  if (call.type === 'prompt') {
    // The protocol only allows text as a prompt argument.
    const textArgs = Object.fromEntries(
      Object.entries(args).map(([name, value]) => [name, typeof value === 'string' ? value : JSON.stringify(value)])
    );
    return mcpClient.getPrompt(item.uid, { name: call.name, arguments: textArgs }, options);
  }

  return mcpClient.callTool(item.uid, { name: call.name, arguments: args }, options);
});

const cancelMcp = (event, { itemUid, callId }) => toResult(async () => mcpClient.cancel(itemUid, callId));

const closeMcp = (event, { itemUid }) => toResult(() => mcpClient.close(itemUid));

const activeMcp = () => toResult(async () => ({ itemUids: mcpClient.getActiveItemUids() }));

const registerMcpEventHandlers = (window) => {
  const sendEvent = (eventName, ...args) => {
    if (window && !window.isDestroyed() && window.webContents && !window.webContents.isDestroyed()) {
      window.webContents.send(eventName, ...args);
    }
  };

  mcpClient = new McpClient(sendEvent);

  ipcMain.handle('renderer:mcp:connect', connectMcp(sendEvent));
  ipcMain.handle('renderer:mcp:refresh', refreshMcp);
  ipcMain.handle('renderer:mcp:call', callMcp);
  ipcMain.handle('renderer:mcp:cancel', cancelMcp);
  ipcMain.handle('renderer:mcp:close', closeMcp);
  ipcMain.handle('renderer:mcp:active', activeMcp);

  app.on('window-all-closed', () => {
    mcpClient.closeAll().catch((error) => console.error('Error closing MCP connections:', error));
  });
};

const getMcpClient = () => mcpClient;

module.exports = {
  registerMcpEventHandlers,
  getMcpClient,
  connectMcp,
  refreshMcp,
  callMcp,
  cancelMcp,
  closeMcp,
  activeMcp
};
