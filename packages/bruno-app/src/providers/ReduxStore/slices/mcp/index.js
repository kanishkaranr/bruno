import { createSlice } from '@reduxjs/toolkit';
import cloneDeep from 'lodash/cloneDeep';
import pick from 'lodash/pick';
import { resolveEnvironmentInheritance } from '@usebruno/common/utils';
import { uuid } from 'utils/common';
import { MCP_MAX_ENTRIES } from 'utils/common/constants';
import {
  findCollectionByUid,
  findEnvironmentInCollection,
  getGlobalEnvironmentVariables,
  getGlobalEnvironmentName,
  getGlobalEnvironmentVariablesMasked
} from 'utils/collections/index';
import { getMcpTarget } from 'utils/mcp/calls';
import {
  connectMcpServer,
  closeMcpConnection,
  approveMcpServer,
  refreshMcpServer,
  callMcpServer,
  cancelMcpServerCall
} from 'utils/network/mcp';

const CONNECTION_SETTINGS = ['transport', 'url', 'headers', 'auth', 'command', 'args', 'cwd', 'env'];

/** What a connection is made from, to tell whether it has been edited since. */
export const getConnectionSettings = (item) =>
  pick(item.draft ? item.draft.request : item.request, CONNECTION_SETTINGS);

const newEntry = () => ({
  status: 'disconnected',
  error: null,
  attempt: null,
  // What a stdio server would run, while the user is asked to allow it.
  approval: null,
  connectedSettings: null,
  session: null,
  lists: null,
  messages: [],
  logs: [],
  target: null,
  drafts: {},
  responses: {}
});

// Keyed by item uid. Kept in memory only.
const entryFor = (state, itemUid) => {
  state[itemUid] = state[itemUid] || newEntry();
  return state[itemUid];
};

const append = (list, value) => {
  list.push(value);
  if (list.length > MCP_MAX_ENTRIES) list.splice(0, list.length - MCP_MAX_ENTRIES);
};

const markListsStale = (entry) => {
  if (entry.lists) entry.lists.stale = true;
};

const slice = createSlice({
  name: 'mcp',
  initialState: {},
  reducers: {
    mcpConnectRequested: (state, { payload: { itemUid, attempt, settings } }) => {
      Object.assign(entryFor(state, itemUid), {
        status: 'connecting',
        error: null,
        attempt,
        approval: null,
        connectedSettings: settings
      });
    },
    mcpApprovalRequested: (state, { payload: { itemUid, approval } }) => {
      Object.assign(entryFor(state, itemUid), { status: 'disconnected', attempt: null, approval });
    },
    dismissMcpApproval: (state, { payload: { itemUid } }) => {
      entryFor(state, itemUid).approval = null;
    },
    mcpConnected: (state, { payload: { itemUid, session, lists } }) => {
      Object.assign(entryFor(state, itemUid), { status: 'connected', error: null, session, lists });
    },
    mcpDisconnectRequested: (state, { payload: { itemUid } }) => {
      const entry = entryFor(state, itemUid);
      Object.assign(entry, { status: 'disconnected', error: null, attempt: null, approval: null });
      markListsStale(entry);
    },
    mcpStatusChanged: (state, { payload: { itemUid, status, error } }) => {
      const entry = entryFor(state, itemUid);
      entry.status = status;
      if (status === 'connecting') entry.error = null;
      if (error) entry.error = error;
      if (status === 'disconnected') markListsStale(entry);
    },
    mcpMessageReceived: (state, { payload }) => {
      append(entryFor(state, payload.itemUid).messages, payload.entry);
    },
    mcpLogReceived: (state, { payload }) => {
      append(entryFor(state, payload.itemUid).logs, payload.text);
    },
    mcpListChanged: (state, { payload }) => {
      markListsStale(entryFor(state, payload.itemUid));
    },
    mcpListsReceived: (state, { payload: { itemUid, lists } }) => {
      entryFor(state, itemUid).lists = lists;
    },
    mcpTargetSelected: (state, { payload: { itemUid, target } }) => {
      entryFor(state, itemUid).target = target;
    },
    mcpDraftChanged: (state, { payload: { itemUid, key, text } }) => {
      entryFor(state, itemUid).drafts[key] = text;
    },
    mcpCallStarted: (state, { payload: { itemUid, key, callId } }) => {
      entryFor(state, itemUid).responses[key] = { callId, running: true };
    },
    mcpCallFinished: (state, { payload: { itemUid, callId, outcome } }) => {
      // Looked up by call id: the response may have moved to a saved call while it ran.
      const { responses } = entryFor(state, itemUid);
      const key = Object.keys(responses).find((candidate) => responses[candidate].callId === callId);
      if (key) responses[key] = { callId, running: false, ...outcome };
    },
    mcpResponseMoved: (state, { payload: { itemUid, from, to } }) => {
      const { responses } = entryFor(state, itemUid);
      if (!responses[from]) return;
      responses[to] = responses[from];
      delete responses[from];
    }
  }
});

export const {
  mcpConnectRequested,
  mcpApprovalRequested,
  dismissMcpApproval,
  mcpConnected,
  mcpDisconnectRequested,
  mcpStatusChanged,
  mcpMessageReceived,
  mcpLogReceived,
  mcpListChanged,
  mcpListsReceived,
  mcpTargetSelected,
  mcpDraftChanged,
  mcpCallStarted,
  mcpCallFinished,
  mcpResponseMoved
} = slice.actions;

// The collection as the main process needs it, with the selected environments resolved.
const getRequestContext = (state, collectionUid) => {
  const collection = cloneDeep(findCollectionByUid(state.collections.collections, collectionUid));
  if (!collection) throw new Error('Collection not found');

  const { globalEnvironments, activeGlobalEnvironmentUid } = state.globalEnvironments;
  collection.globalEnvironmentVariables = getGlobalEnvironmentVariables({ globalEnvironments, activeGlobalEnvironmentUid });
  collection.globalEnvironmentName = getGlobalEnvironmentName({ globalEnvironments, activeGlobalEnvironmentUid });
  collection.globalEnvSecrets = getGlobalEnvironmentVariablesMasked({ globalEnvironments, activeGlobalEnvironmentUid });

  const environment = resolveEnvironmentInheritance({
    environments: collection.environments,
    targetEnvironment: findEnvironmentInCollection(collection, collection.activeEnvironmentUid)
  });

  return { collection, environment, runtimeVariables: collection.runtimeVariables };
};

export const connectMcp = (item, collectionUid) => async (dispatch, getState) => {
  const itemUid = item.uid;
  const attempt = uuid();
  const context = getRequestContext(getState(), collectionUid);

  dispatch(mcpConnectRequested({ itemUid, attempt, settings: getConnectionSettings(item) }));
  const result = await connectMcpServer({ item: cloneDeep(item), ...context })
    .catch((error) => ({ success: false, error: { message: error.message } }));

  const current = getState().mcp[itemUid].attempt;
  if (current !== attempt) {
    // Cancelled while connecting (a newer attempt replaces the connection by itself).
    if (result.success && !current) await closeMcpConnection(itemUid);
    return;
  }

  if (result.success) {
    dispatch(mcpConnected({ itemUid, session: result.session, lists: result.lists }));
  } else if (result.approvalRequired) {
    const approval = { ...result.approvalRequired, collectionPath: context.collection.pathname };
    dispatch(mcpApprovalRequested({ itemUid, approval }));
  } else {
    dispatch(mcpStatusChanged({ itemUid, status: 'error', error: result.error }));
  }
};

export const approveMcp = (item, collectionUid) => async (dispatch, getState) => {
  const itemUid = item.uid;
  const { collectionPath, hash } = getState().mcp[itemUid].approval;
  dispatch(dismissMcpApproval({ itemUid }));

  const result = await approveMcpServer({ collectionPath, hash })
    .catch((error) => ({ success: false, error: { message: error.message } }));
  if (!result.success) {
    dispatch(mcpStatusChanged({ itemUid, status: 'error', error: result.error }));
    return;
  }

  await dispatch(connectMcp(item, collectionUid));
};

export const disconnectMcp = (itemUid) => async (dispatch) => {
  dispatch(mcpDisconnectRequested({ itemUid }));
  await closeMcpConnection(itemUid);
};

export const refreshMcpLists = (itemUid) => async (dispatch, getState) => {
  const result = await refreshMcpServer(itemUid)
    .catch((error) => ({ success: false, error: { message: error.message } }));
  const lists = result.success
    ? result.lists
    : { ...getState().mcp[itemUid].lists, errors: [{ kind: 'lists', ...result.error }] };

  dispatch(mcpListsReceived({ itemUid, lists }));
};

/** Sends what the call editor shows. Does nothing unless the server is connected. */
export const sendMcpCall = (item, collectionUid) => async (dispatch, getState) => {
  const itemUid = item.uid;
  const connection = getState().mcp[itemUid];
  if (connection?.status !== 'connected') return;

  const target = getMcpTarget(item, connection);
  if (!target || connection.responses[target.key]?.running) return;

  const callId = uuid();
  const context = getRequestContext(getState(), collectionUid);
  dispatch(mcpCallStarted({ itemUid, key: target.key, callId }));

  const { success, result, durationMs, schemaError, error } = await callMcpServer({
    item: cloneDeep(item),
    ...context,
    call: target.call,
    callId
  }).catch((failure) => ({ success: false, error: { message: failure.message } }));

  const outcome = success ? { result, durationMs, schemaError } : { error };
  dispatch(mcpCallFinished({ itemUid, callId, outcome }));
};

export const cancelMcpCall = (itemUid, key) => async (dispatch, getState) => {
  const { callId } = getState().mcp[itemUid].responses[key];
  await cancelMcpServerCall(itemUid, callId);
};

export default slice.reducer;
