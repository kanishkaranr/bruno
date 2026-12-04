import { createSlice } from '@reduxjs/toolkit';
import cloneDeep from 'lodash/cloneDeep';
import pick from 'lodash/pick';
import { resolveEnvironmentInheritance } from '@usebruno/common/utils';
import { uuid } from 'utils/common';
import {
  findCollectionByUid,
  findEnvironmentInCollection,
  getGlobalEnvironmentVariables,
  getGlobalEnvironmentName
} from 'utils/collections/index';
import { connectMcpServer, closeMcpConnection } from 'utils/network/mcp';

const MAX_ENTRIES = 500;
const CONNECTION_SETTINGS = ['transport', 'url', 'headers', 'auth', 'command', 'args', 'cwd', 'env'];

/** What a connection is made from, to tell whether it has been edited since. */
export const getConnectionSettings = (item) =>
  pick(item.draft ? item.draft.request : item.request, CONNECTION_SETTINGS);

const newEntry = () => ({
  status: 'disconnected',
  error: null,
  attempt: null,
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
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
};

const markListsStale = (entry) => {
  if (entry.lists) entry.lists.stale = true;
};

const slice = createSlice({
  name: 'mcp',
  initialState: {},
  reducers: {
    mcpConnectRequested: (state, { payload: { itemUid, attempt, settings } }) => {
      Object.assign(entryFor(state, itemUid), { status: 'connecting', error: null, attempt, connectedSettings: settings });
    },
    mcpConnected: (state, { payload: { itemUid, session, lists } }) => {
      Object.assign(entryFor(state, itemUid), { status: 'connected', error: null, session, lists });
    },
    mcpDisconnectRequested: (state, { payload: { itemUid } }) => {
      const entry = entryFor(state, itemUid);
      Object.assign(entry, { status: 'disconnected', error: null, attempt: null });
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
    }
  }
});

export const {
  mcpConnectRequested,
  mcpConnected,
  mcpDisconnectRequested,
  mcpStatusChanged,
  mcpMessageReceived,
  mcpLogReceived,
  mcpListChanged
} = slice.actions;

// The collection as the main process needs it, with the selected environments resolved.
const getRequestContext = (state, collectionUid) => {
  const collection = cloneDeep(findCollectionByUid(state.collections.collections, collectionUid));
  if (!collection) throw new Error('Collection not found');

  const { globalEnvironments, activeGlobalEnvironmentUid } = state.globalEnvironments;
  collection.globalEnvironmentVariables = getGlobalEnvironmentVariables({ globalEnvironments, activeGlobalEnvironmentUid });
  collection.globalEnvironmentName = getGlobalEnvironmentName({ globalEnvironments, activeGlobalEnvironmentUid });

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
  } else {
    dispatch(mcpStatusChanged({ itemUid, status: 'error', error: result.error }));
  }
};

export const disconnectMcp = (itemUid) => async (dispatch) => {
  dispatch(mcpDisconnectRequested({ itemUid }));
  await closeMcpConnection(itemUid);
};

export default slice.reducer;
