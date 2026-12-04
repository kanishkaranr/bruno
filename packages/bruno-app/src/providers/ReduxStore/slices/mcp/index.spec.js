import { configureStore } from '@reduxjs/toolkit';
import mcpReducer, {
  mcpStatusChanged,
  mcpMessageReceived,
  mcpLogReceived,
  mcpListChanged,
  connectMcp,
  disconnectMcp,
  getConnectionSettings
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

  it('compares connection settings from the draft', () => {
    const edited = { ...item, draft: { request: { ...item.request, url: 'https://other.test' } } };

    expect(getConnectionSettings(edited).url).toBe('https://other.test');
    expect(getConnectionSettings(item)).not.toEqual(getConnectionSettings(edited));
  });
});
