import { configureStore } from '@reduxjs/toolkit';
import { itemSchema } from '@usebruno/schema';
import collectionsReducer, { updateMcpConfig, updateRequestBody } from './index';
import { newMcpRequest } from './actions';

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
