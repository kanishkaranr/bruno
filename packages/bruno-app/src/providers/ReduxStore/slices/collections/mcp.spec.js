import { configureStore } from '@reduxjs/toolkit';
import { itemSchema } from '@usebruno/schema';
import collectionsReducer, { collectionChangeFileEvent, updateMcpConfig, updateRequestBody } from './index';
import { newMcpRequest } from './actions';
import { areItemsTheSameExceptSeqUpdate } from 'utils/collections';

// The nanoid stub used by Jest has no `customAlphabet`.
jest.mock('utils/common', () => {
  let count = 0;
  return {
    ...jest.requireActual('utils/common'),
    uuid: () => `${count++}`.padStart(21, 'u')
  };
});

const savedItem = () => ({
  uid: 'aaaaaaaaaaaaaaaaaaaaa',
  type: 'mcp-request',
  name: 'Server',
  request: { transport: 'http', url: '', body: { mode: 'mcp', mcp: [] } }
});

const stateWithItem = () => ({ collections: [{ uid: 'col1', items: [savedItem()] }] });
const ids = { collectionUid: 'col1', itemUid: 'aaaaaaaaaaaaaaaaaaaaa' };
const itemIn = (state) => state.collections[0].items[0];

describe('MCP item editing', () => {
  it('changes only connection fields, in the draft', () => {
    const state = collectionsReducer(stateWithItem(), updateMcpConfig({
      ...ids,
      patch: { url: 'https://mcp.test', transport: 'stdio', body: null }
    }));

    expect(itemIn(state).draft.request).toEqual({
      transport: 'stdio',
      url: 'https://mcp.test',
      body: { mode: 'mcp', mcp: [] }
    });
    expect(itemIn(state).request.url).toBe('');
  });

  it('stores saved calls in the draft body', () => {
    const calls = [{ uid: 'c1', title: 'Echo' }];

    const state = collectionsReducer(stateWithItem(), updateRequestBody({ ...ids, content: calls }));

    expect(itemIn(state).draft.request.body.mcp).toEqual(calls);
  });
});

describe('reading the file back', () => {
  it('keeps the uids of saved calls, so the selection and responses stay with them', () => {
    const state = stateWithItem();
    state.collections[0].items[0].request.body.mcp = [{ uid: 'before', title: 'Echo', type: 'tool', name: 'echo' }];
    const data = savedItem();
    data.request.body.mcp = [{ uid: 'after', title: 'Renamed', type: 'tool', name: 'echo' }];

    const next = collectionsReducer(state, collectionChangeFileEvent({
      file: { meta: { collectionUid: 'col1', name: 'Server.yml', pathname: '/c/Server.yml' }, data }
    }));

    expect(itemIn(next).request.body.mcp).toEqual([{ uid: 'before', title: 'Renamed', type: 'tool', name: 'echo' }]);
  });
});

describe('reading back a save that added a call', () => {
  it('keeps the uid the call had in the draft', () => {
    const state = stateWithItem();
    const added = { uid: 'added', title: 'New', type: 'tool', name: 'echo' };
    const edited = collectionsReducer(state, updateRequestBody({ ...ids, content: [added] }));
    const data = savedItem();
    data.request.body.mcp = [{ ...added, uid: 'reread' }];

    const next = collectionsReducer(edited, collectionChangeFileEvent({
      file: { meta: { collectionUid: 'col1', name: 'Server.yml', pathname: '/c/Server.yml' }, data }
    }));

    expect(itemIn(next).request.body.mcp[0].uid).toBe('added');
    expect(itemIn(next).draft).toBeNull();
  });
});

describe('re-reading a stdio MCP request', () => {
  it('keeps the uids of env entries, so their rows are not replaced', () => {
    const state = stateWithItem();
    state.collections[0].items[0].request.env = [{ uid: 'before', name: 'A', value: '1', enabled: true }];
    const data = savedItem();
    data.request.env = [{ uid: 'after', name: 'A', value: '2', enabled: true }];

    const next = collectionsReducer(state, collectionChangeFileEvent({
      file: { meta: { collectionUid: 'col1', name: 'Server.yml', pathname: '/c/Server.yml' }, data }
    }));

    expect(itemIn(next).request.env).toEqual([{ uid: 'before', name: 'A', value: '2', enabled: true }]);
  });
});

describe('areItemsTheSameExceptSeqUpdate for MCP', () => {
  const withEntries = (uid) => {
    const item = savedItem();
    item.request.body.mcp = [{ uid, title: 'Echo', type: 'tool', name: 'echo' }];
    item.request.env = [{ uid, name: 'A', value: '1', enabled: true }];
    item.request.vars = { req: [{ uid, name: 'n', value: '1', enabled: true }], res: [] };
    return item;
  };

  it('ignores the uids a re-read gives calls, env entries and variables', () => {
    expect(areItemsTheSameExceptSeqUpdate(withEntries('one'), withEntries('two'))).toBe(true);
  });
});

describe('newMcpRequest', () => {
  it('asks for a request file the schema accepts', async () => {
    const invoke = jest.fn(async () => ({}));
    window.ipcRenderer = { invoke };
    const collection = { uid: 'col1', format: 'yml', pathname: '/tmp/col', items: [] };
    const store = configureStore({
      reducer: { collections: () => ({ collections: [collection] }), app: (state = {}) => state }
    });

    await store.dispatch(newMcpRequest({ requestName: 'Notes', filename: 'Notes', requestUrl: 'https://mcp.test', collectionUid: 'col1' }));

    const [channel, pathname, item] = invoke.mock.calls[0];
    expect(channel).toBe('renderer:new-request');
    expect(pathname).toBe('/tmp/col/Notes.yml');
    expect(item).toMatchObject({ type: 'mcp-request', seq: 1, request: { url: 'https://mcp.test', transport: 'http' } });
    await expect(itemSchema.validate(item)).resolves.toBeTruthy();
  });
});
