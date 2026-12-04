import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpCallEditor from './index';

const mockDispatch = jest.fn();
let mockConnection;

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector({ mcp: mockConnection ? { item1: mockConnection } : {}, app: { preferences: {} } })
}));

jest.mock('utils/common', () => ({ uuid: () => 'new-call' }));

jest.mock('providers/ReduxStore/slices/mcp', () => ({
  mcpTargetSelected: (payload) => ({ type: 'target', ...payload }),
  mcpDraftChanged: (payload) => ({ type: 'draft', ...payload }),
  mcpResponseMoved: (payload) => ({ type: 'moved', ...payload }),
  sendMcpCall: (item, collectionUid) => ({ type: 'send', itemUid: item.uid, collectionUid }),
  cancelMcpCall: (itemUid, key) => ({ type: 'cancel', itemUid, key })
}));

jest.mock('providers/ReduxStore/slices/collections', () => ({
  updateRequestBody: (payload) => ({ type: 'body', ...payload })
}));

jest.mock('components/RequestPane/McpArgumentForm', () => ({ value, onChange }) => (
  <textarea data-testid="args" value={value} onChange={(event) => onChange(event.target.value)} />
));

jest.mock('components/Portal', () => ({ children }) => children);
jest.mock('components/Modal', () => ({ children, handleConfirm, confirmDisabled }) => (
  <div>
    {children}
    <button type="button" disabled={confirmDisabled} onClick={handleConfirm}>Confirm</button>
  </div>
));

const saved = { uid: 'a', title: 'first', type: 'tool', name: 'echo', uri: '', arguments: '{"n":1}', selected: true };
const itemWith = (calls = []) => ({ uid: 'item1', request: { body: { mode: 'mcp', mcp: calls } } });
const connection = (patch) => ({
  status: 'connected',
  target: { toolName: 'echo' },
  drafts: {},
  responses: {},
  lists: { tools: [{ name: 'echo', description: 'Echo text', inputSchema: { type: 'object' } }] },
  ...patch
});

const renderEditor = (item = itemWith()) => render(
  <ThemeProvider>
    <McpCallEditor item={item} collection={{ uid: 'col1' }} />
  </ThemeProvider>
);

const send = () => screen.getByTestId('mcp-send');
const type = (text) => fireEvent.change(screen.getByTestId('args'), { target: { value: text } });
const dispatched = () => mockDispatch.mock.calls.map(([action]) => action);

describe('McpCallEditor', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockConnection = connection();
  });

  it('asks for a tool when none is picked', () => {
    mockConnection = connection({ target: null });
    renderEditor();

    expect(screen.getByText('Pick a tool to build a call')).toBeInTheDocument();
  });

  it('keeps what is typed for an unsaved tool apart from the request, and sends it', () => {
    renderEditor();

    expect(screen.getByText('Echo text')).toBeInTheDocument();
    type('{"x":1}');
    fireEvent.click(send());

    expect(dispatched()).toEqual([
      { type: 'draft', itemUid: 'item1', key: 'tool:echo', text: '{"x":1}' },
      { type: 'send', itemUid: 'item1', collectionUid: 'col1' }
    ]);
  });

  it('cannot send while disconnected', () => {
    mockConnection = connection({ status: 'disconnected' });
    renderEditor();

    expect(send()).toBeDisabled();
  });

  it('offers to cancel a running call', () => {
    mockConnection = connection({ responses: { 'tool:echo': { running: true } } });
    renderEditor();

    expect(send().textContent).toBe('Cancel');
    fireEvent.click(send());

    expect(dispatched()).toEqual([{ type: 'cancel', itemUid: 'item1', key: 'tool:echo' }]);
  });

  it('writes edits of a saved call into the request', () => {
    mockConnection = connection({ target: { callUid: 'a' } });
    renderEditor(itemWith([saved]));

    expect(screen.queryByTestId('mcp-save-call')).toBeNull();
    type('{"n":2}');

    expect(dispatched()).toEqual([
      { type: 'body', itemUid: 'item1', collectionUid: 'col1', content: [{ ...saved, arguments: '{"n":2}' }] }
    ]);
  });

  it('saves the filled form as a call and keeps its response with it', () => {
    mockConnection = connection({ drafts: { 'tool:echo': '{"x":1}' } });
    renderEditor();

    fireEvent.click(screen.getByTestId('mcp-save-call'));
    expect(screen.getByText('Confirm')).toBeDisabled();
    fireEvent.change(screen.getByTestId('mcp-call-title'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByText('Confirm'));

    const [body, moved, target] = dispatched();
    expect(body.content).toEqual([
      { uid: 'new-call', title: 'hello', type: 'tool', name: 'echo', uri: '', arguments: '{"x":1}', selected: true }
    ]);
    expect(moved).toEqual({ type: 'moved', itemUid: 'item1', from: 'tool:echo', to: 'call:new-call' });
    expect(target).toEqual({ type: 'target', itemUid: 'item1', target: { callUid: 'new-call' } });
    expect(screen.queryByTestId('mcp-call-title')).toBeNull();
  });
});
