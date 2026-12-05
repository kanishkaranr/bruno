import { configureStore } from '@reduxjs/toolkit';
import mcpReducer, {
  mcpStatusChanged,
  mcpMessageReceived,
  mcpLogReceived,
  mcpListChanged,
  connectMcp,
  approveMcp,
  dismissMcpApproval,
  disconnectMcp,
  getConnectionSettings,
  mcpTargetSelected,
  mcpDraftChanged,
  mcpResponseMoved,
  sendMcpCall,
  cancelMcpCall,
  refreshMcpLists
} from './index';

// The nanoid stub used by Jest has no `customAlphabet`.
jest.mock('utils/common', () => {
  let count = 0;
  return {
    ...jest.requireActual('utils/common'),
    uuid: () => `${count++}`.padStart(21, 'u')
  };
});

const itemUid = 'item1';

const entry = (state) => state[itemUid];
const reduce = (...actions) => actions.reduce(mcpReducer, undefined);
const status = (value, error) => mcpStatusChanged({ itemUid, status: value, error });

describe('mcp slice', () => {
  it('follows status events and keeps the cause of a failure', () => {
    expect(entry(reduce(status('connecting'))).status).toBe('connecting');

    const failed = entry(reduce(status('connecting'), status('error', { message: 'refused' })));

    expect(failed).toMatchObject({ status: 'error', error: { message: 'refused' } });
    expect(entry(reduce(status('error', { message: 'x' }), status('connecting'))).error).toBeNull();
  });

  it('keeps only the last 500 messages and logs', () => {
    const messages = Array.from({ length: 510 }, (_, id) => mcpMessageReceived({ itemUid, entry: { id } }));
    const logs = Array.from({ length: 510 }, (_, id) => mcpLogReceived({ itemUid, text: String(id) }));

    const state = entry(reduce(...messages, ...logs));

    expect(state.messages).toHaveLength(500);
    expect(state.messages[0]).toEqual({ id: 10 });
    expect(state.logs).toHaveLength(500);
    expect(state.logs[499]).toBe('509');
  });

  it('keeps drafts and responses on disconnect but marks the lists out of date', () => {
    const connected = {
      [itemUid]: {
        status: 'connected',
        lists: { tools: [{ name: 'echo' }] },
        drafts: { 'tool:echo': '{}' },
        responses: { 'tool:echo': { result: 1 } }
      }
    };

    const state = entry(mcpReducer(connected, status('disconnected')));

    expect(state.status).toBe('disconnected');
    expect(state.drafts).toEqual({ 'tool:echo': '{}' });
    expect(state.responses).toEqual({ 'tool:echo': { result: 1 } });
    expect(state.lists).toEqual({ tools: [{ name: 'echo' }], stale: true });
  });

  it('marks the lists out of date when the server says they changed', () => {
    const connected = { [itemUid]: { status: 'connected', lists: { tools: [] } } };

    expect(entry(mcpReducer(connected, mcpListChanged({ itemUid }))).lists.stale).toBe(true);
  });
});

describe('mcp thunks', () => {
  const item = { uid: itemUid, type: 'mcp-request', request: { transport: 'http', url: 'https://mcp.test', headers: [] } };
  const collection = { uid: 'col1', environments: [], items: [item], runtimeVariables: { a: '1' } };
  let invoke;

  const makeStore = () => configureStore({
    reducer: {
      mcp: mcpReducer,
      collections: () => ({ collections: [collection] }),
      globalEnvironments: () => ({ globalEnvironments: [], activeGlobalEnvironmentUid: null })
    }
  });

  const deferred = () => {
    let resolve;
    const promise = new Promise((done) => {
      resolve = done;
    });
    return { promise, resolve };
  };

  beforeEach(() => {
    invoke = jest.fn(async () => ({ success: true, session: { era: 'modern' }, lists: { tools: [] } }));
    window.ipcRenderer = { invoke };
  });

  it('connects with the item, collection and variables', async () => {
    const store = makeStore();

    await store.dispatch(connectMcp(item, 'col1'));

    expect(invoke).toHaveBeenCalledWith('renderer:mcp:connect', expect.objectContaining({
      item,
      collection: expect.objectContaining({ uid: 'col1' }),
      runtimeVariables: { a: '1' }
    }));
    expect(entry(store.getState().mcp)).toMatchObject({
      status: 'connected',
      session: { era: 'modern' },
      lists: { tools: [] },
      connectedSettings: getConnectionSettings(item)
    });
  });

  it('shows why a connection failed', async () => {
    invoke.mockResolvedValue({ success: false, error: { message: 'Enter a server URL' } });
    const store = makeStore();

    await store.dispatch(connectMcp(item, 'col1'));

    expect(entry(store.getState().mcp)).toMatchObject({ status: 'error', error: { message: 'Enter a server URL' } });
  });

  it('ignores the outcome of a connect that was cancelled, and closes what it opened', async () => {
    const pending = deferred();
    invoke.mockImplementation((channel) => (channel === 'renderer:mcp:connect' ? pending.promise : Promise.resolve({ success: true })));
    const store = makeStore();

    const connecting = store.dispatch(connectMcp(item, 'col1'));
    await store.dispatch(disconnectMcp(itemUid));
    pending.resolve({ success: true, session: {}, lists: {} });
    await connecting;

    expect(entry(store.getState().mcp).status).toBe('disconnected');
    expect(invoke.mock.calls.filter(([channel]) => channel === 'renderer:mcp:close')).toHaveLength(2);
  });

  const approvalRequired = { hash: 'h1', command: 'node', args: [], cwd: '/work', env: {} };
  const askingStore = async () => {
    invoke.mockResolvedValueOnce({ success: false, approvalRequired });
    const store = makeStore();
    await store.dispatch(connectMcp(item, 'col1'));
    return store;
  };
  const channels = () => invoke.mock.calls.map(([channel]) => channel);

  it('waits for approval instead of reporting a failure', async () => {
    collection.pathname = '/work';

    const store = await askingStore();

    expect(entry(store.getState().mcp)).toMatchObject({
      status: 'disconnected',
      error: null,
      approval: { ...approvalRequired, collectionPath: '/work' }
    });
  });

  it('records the approval and then connects', async () => {
    collection.pathname = '/work';
    const store = await askingStore();

    await store.dispatch(approveMcp(item, 'col1'));

    expect(invoke).toHaveBeenCalledWith('renderer:mcp:approve', { collectionPath: '/work', hash: 'h1' });
    expect(channels()).toEqual(['renderer:mcp:connect', 'renderer:mcp:approve', 'renderer:mcp:connect']);
    expect(entry(store.getState().mcp)).toMatchObject({ status: 'connected', approval: null });
  });

  it('shows why an approval was refused', async () => {
    const store = await askingStore();
    invoke.mockResolvedValueOnce({ success: false, error: { message: 'Nothing is waiting for this approval' } });

    await store.dispatch(approveMcp(item, 'col1'));

    expect(entry(store.getState().mcp)).toMatchObject({ status: 'error', error: { message: 'Nothing is waiting for this approval' } });
    expect(channels()).toHaveLength(2);
  });

  it('starts nothing when the approval is dismissed', async () => {
    const store = await askingStore();

    store.dispatch(dismissMcpApproval({ itemUid }));

    expect(entry(store.getState().mcp)).toMatchObject({ status: 'disconnected', approval: null });
    expect(channels()).toEqual(['renderer:mcp:connect']);
  });

  it('tells the main process which global variables are secret', async () => {
    const store = configureStore({
      reducer: {
        mcp: mcpReducer,
        collections: () => ({ collections: [collection] }),
        globalEnvironments: () => ({
          activeGlobalEnvironmentUid: 'g1',
          globalEnvironments: [{ uid: 'g1', name: 'Global', variables: [{ name: 'pass', value: 'x', enabled: true, secret: true }] }]
        })
      }
    });

    await store.dispatch(connectMcp(item, 'col1'));

    expect(invoke.mock.calls[0][1].collection.globalEnvSecrets).toEqual(['pass']);
  });

  it('compares connection settings from the draft', () => {
    const edited = { ...item, draft: { request: { ...item.request, url: 'https://other.test' } } };

    expect(getConnectionSettings(edited).url).toBe('https://other.test');
    expect(getConnectionSettings(item)).not.toEqual(getConnectionSettings(edited));
  });
});

describe('mcp calls', () => {
  const item = { uid: itemUid, type: 'mcp-request', request: { transport: 'http', body: { mode: 'mcp', mcp: [] } } };
  const collection = { uid: 'col1', environments: [], items: [item], runtimeVariables: {} };
  let invoke;
  let answers;

  const makeStore = () => configureStore({
    reducer: {
      mcp: mcpReducer,
      collections: () => ({ collections: [collection] }),
      globalEnvironments: () => ({ globalEnvironments: [], activeGlobalEnvironmentUid: null })
    }
  });

  const connectedStore = async () => {
    const store = makeStore();
    await store.dispatch(connectMcp(item, 'col1'));
    store.dispatch(mcpTargetSelected({ itemUid, target: { toolName: 'echo' } }));
    store.dispatch(mcpDraftChanged({ itemUid, key: 'tool:echo', text: '{"text":"hi"}' }));
    return store;
  };

  const calls = (channel) => invoke.mock.calls.filter(([name]) => name === channel).map(([, payload]) => payload);
  const responses = (store) => entry(store.getState().mcp).responses;

  beforeEach(() => {
    answers = {
      'renderer:mcp:connect': { success: true, session: {}, lists: { tools: [{ name: 'echo' }] } },
      'renderer:mcp:call': { success: true, result: { content: [] }, durationMs: 12 }
    };
    invoke = jest.fn(async (channel) => answers[channel] ?? { success: true });
    window.ipcRenderer = { invoke };
  });

  it('sends the picked call and keeps its response', async () => {
    const store = await connectedStore();

    await store.dispatch(sendMcpCall(item, 'col1'));

    expect(calls('renderer:mcp:call')[0]).toMatchObject({
      item,
      call: { type: 'tool', name: 'echo', arguments: '{"text":"hi"}' }
    });
    expect(responses(store)['tool:echo']).toMatchObject({ running: false, result: { content: [] }, durationMs: 12 });
  });

  it('keeps what is wrong with a reply that does not match the output schema', async () => {
    answers['renderer:mcp:call'] = { success: true, result: { content: [] }, durationMs: 12, schemaError: 'data/total must be number' };
    const store = await connectedStore();

    await store.dispatch(sendMcpCall(item, 'col1'));

    expect(responses(store)['tool:echo']).toMatchObject({ result: { content: [] }, schemaError: 'data/total must be number' });
  });

  it('keeps why a call failed', async () => {
    answers['renderer:mcp:call'] = { success: false, error: { message: 'Method not found', code: -32601 } };
    const store = await connectedStore();

    await store.dispatch(sendMcpCall(item, 'col1'));

    expect(responses(store)['tool:echo']).toMatchObject({ running: false, error: { code: -32601 } });
  });

  it('sends nothing while disconnected or while the same call runs', async () => {
    const store = makeStore();
    store.dispatch(mcpTargetSelected({ itemUid, target: { toolName: 'echo' } }));
    await store.dispatch(sendMcpCall(item, 'col1'));
    expect(calls('renderer:mcp:call')).toHaveLength(0);

    const connected = await connectedStore();
    answers['renderer:mcp:call'] = new Promise(() => {});
    connected.dispatch(sendMcpCall(item, 'col1'));
    connected.dispatch(sendMcpCall(item, 'col1'));

    expect(calls('renderer:mcp:call')).toHaveLength(1);
    expect(responses(connected)['tool:echo'].running).toBe(true);

    await connected.dispatch(cancelMcpCall(itemUid, 'tool:echo'));

    expect(calls('renderer:mcp:cancel')).toEqual([{ itemUid, callId: calls('renderer:mcp:call')[0].callId }]);
  });

  it('moves a response to the call it was saved as', async () => {
    const store = await connectedStore();
    await store.dispatch(sendMcpCall(item, 'col1'));

    store.dispatch(mcpResponseMoved({ itemUid, from: 'tool:echo', to: 'call:c1' }));

    expect(Object.keys(responses(store))).toEqual(['call:c1']);
  });

  it('replaces the lists on refresh, and says when that fails', async () => {
    const store = await connectedStore();
    answers['renderer:mcp:refresh'] = { success: true, lists: { tools: [] } };

    await store.dispatch(refreshMcpLists(itemUid));
    expect(entry(store.getState().mcp).lists).toEqual({ tools: [] });

    answers['renderer:mcp:refresh'] = { success: false, error: { message: 'timed out' } };
    await store.dispatch(refreshMcpLists(itemUid));

    expect(entry(store.getState().mcp).lists).toEqual({ tools: [], errors: [{ kind: 'lists', message: 'timed out' }] });
  });
});
