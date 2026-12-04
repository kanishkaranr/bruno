const { ipcMain, app } = require('electron');
const { McpClient, toMcpError } = require('@usebruno/requests');
const { prepareMcpRequest, createMcpInterpolator, getMcpTimeout } = require('./prepare-mcp-request');
const interpolateMcpArguments = require('./interpolate-mcp-arguments');
const { findServerVariables, keepAsWritten } = require('./mcp-server-variables');
const { hashStdioConfig, McpApprovalStore } = require('../../store/mcp-approvals');
const { McpServerVariableStore } = require('../../store/mcp-server-variables');

let mcpClient;
let approvals;
// Hashes the user has been asked about and not yet answered, by collection path.
const awaitingApproval = new Map();
let serverVariables;
// A refresh names only the item, so the collection it connected from is remembered.
const collectionPaths = new Map();

const listServer = async (itemUid) => {
  const lists = await mcpClient.list(itemUid);
  serverVariables.add(collectionPaths.get(itemUid), findServerVariables(lists));
  return lists;
};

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

  const { itemUid, config, timeout, approval } = prepared;
  if (config.transport === 'stdio') {
    const hash = hashStdioConfig(config);
    if (!approvals.isApproved(collection.pathname, hash)) {
      awaitingApproval.set(collection.pathname, (awaitingApproval.get(collection.pathname) || new Set()).add(hash));
      return { success: false, approvalRequired: { hash, ...approval } };
    }
  }

  const session = await mcpClient.connect({ itemUid, collectionUid: collection.uid, config, timeout });
  collectionPaths.set(itemUid, collection.pathname);
  return { session, lists: await listServer(itemUid) };
});

const approveMcp = (event, { collectionPath, hash }) => toResult(async () => {
  if (!awaitingApproval.get(collectionPath)?.delete(hash)) throw new Error('Nothing is waiting for this approval');
  approvals.approve(collectionPath, hash);
});

const refreshMcp = (event, { itemUid }) => toResult(async () => ({ lists: await listServer(itemUid) }));

const callMcp = (event, { item, collection, environment, runtimeVariables, call, callId }) => toResult(async () => {
  if (!mcpClient.isConnected(item.uid)) throw new Error('Not connected');

  const interpolate = keepAsWritten(
    createMcpInterpolator(item, collection, environment, runtimeVariables),
    serverVariables.get(collection.pathname)
  );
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
  approvals = new McpApprovalStore();
  awaitingApproval.clear();
  serverVariables = new McpServerVariableStore();
  collectionPaths.clear();

  ipcMain.handle('renderer:mcp:connect', connectMcp(sendEvent));
  ipcMain.handle('renderer:mcp:approve', approveMcp);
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
  approveMcp,
  refreshMcp,
  callMcp,
  cancelMcp,
  closeMcp,
  activeMcp
};
