import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpCatalog from './index';

const mockDispatch = jest.fn();
let mockConnection;

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector({ mcp: mockConnection ? { item1: mockConnection } : {}, app: { preferences: {} } })
}));

jest.mock('providers/ReduxStore/slices/mcp', () => ({
  mcpTargetSelected: (payload) => ({ type: 'target', ...payload }),
  refreshMcpLists: (itemUid) => ({ type: 'refresh', itemUid })
}));

jest.mock('providers/ReduxStore/slices/collections', () => ({
  updateRequestBody: (payload) => ({ type: 'body', ...payload })
}));

jest.mock('components/Portal', () => ({ children }) => children);
jest.mock('components/Modal', () => ({ children, handleConfirm, confirmDisabled }) => (
  <div>
    {children}
    <button type="button" disabled={confirmDisabled} onClick={handleConfirm}>Confirm</button>
  </div>
));

const call = (uid, title, patch) => ({ uid, title, type: 'tool', name: 'search', uri: '', arguments: '{}', selected: false, ...patch });
const itemWith = (calls = []) => ({ uid: 'item1', request: { body: { mode: 'mcp', mcp: calls } } });

const tools = [
  { name: 'search', description: 'Find orders' },
  { name: 'get_user', description: 'Look up a person' }
];
const connected = (patch) => ({ status: 'connected', lists: { tools }, ...patch });

const renderCatalog = (item = itemWith()) => render(
  <ThemeProvider>
    <McpCatalog item={item} collection={{ uid: 'col1' }} />
  </ThemeProvider>
);

const toolRows = () => screen.queryAllByTestId(/^mcp-tool-/).map((row) => row.dataset.testid);
const search = (text) => fireEvent.change(screen.getByTestId('mcp-search'), { target: { value: text } });
const dispatched = () => mockDispatch.mock.calls.map(([action]) => action);

describe('McpCatalog', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockConnection = connected();
  });

  it('lists the tools with their descriptions and picks one', () => {
    renderCatalog();

    expect(screen.getByText('Tools (2)')).toBeInTheDocument();
    expect(screen.getByText('Look up a person')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('mcp-tool-get_user'));

    expect(dispatched()).toEqual([{ type: 'target', itemUid: 'item1', target: { toolName: 'get_user' } }]);
  });

  it('searches names, descriptions and saved call titles', () => {
    renderCatalog(itemWith([call('a', 'admin lookup', { name: 'get_user' })]));

    search('orders');
    expect(toolRows()).toEqual(['mcp-tool-search']);

    search('ADMIN');
    expect(toolRows()).toEqual(['mcp-tool-get_user']);
    expect(screen.getByText('admin lookup')).toBeInTheDocument();
  });

  it('shows saved calls while disconnected, and says what to do when there are none', () => {
    mockConnection = undefined;
    const { unmount } = renderCatalog(itemWith([call('a', 'recent')]));

    expect(toolRows()).toEqual(['mcp-tool-search']);
    expect(screen.getByText('recent')).toBeInTheDocument();
    unmount();

    renderCatalog();
    expect(screen.getByText('Connect to see what can be called')).toBeInTheDocument();
  });

  it('opens a saved call, marking it as the one to open next time', () => {
    renderCatalog(itemWith([call('a', 'first', { selected: true }), call('b', 'second')]));

    fireEvent.click(screen.getByText('first'));
    expect(dispatched()).toEqual([{ type: 'target', itemUid: 'item1', target: { callUid: 'a' } }]);

    mockDispatch.mockClear();
    fireEvent.click(screen.getByText('second'));

    expect(dispatched()[1].content.map(({ selected }) => selected)).toEqual([false, true]);
  });

  it('renames and deletes a saved call', () => {
    renderCatalog(itemWith([call('a', 'first')]));

    fireEvent.click(screen.getByTestId('mcp-call-rename'));
    expect(screen.getByTestId('mcp-call-title').value).toBe('first');
    fireEvent.change(screen.getByTestId('mcp-call-title'), { target: { value: ' renamed ' } });
    fireEvent.click(screen.getByText('Confirm'));

    expect(dispatched().at(-1).content[0].title).toBe('renamed');
    expect(screen.queryByTestId('mcp-call-title')).toBeNull();

    fireEvent.click(screen.getByTestId('mcp-call-delete'));

    expect(dispatched().at(-1)).toMatchObject({ type: 'body', content: [] });
  });

  const offering = {
    tools: [],
    resources: [{ uri: 'notes://one', name: 'First note' }],
    resourceTemplates: [{ uriTemplate: 'notes://{id}', name: 'Note by id' }],
    prompts: [{ name: 'greet', description: 'Say hello' }]
  };

  it.each([
    ['mcp-resource-notes://one', { resourceUri: 'notes://one' }],
    ['mcp-template-notes://{id}', { templateUri: 'notes://{id}' }],
    ['mcp-prompt-greet', { promptName: 'greet' }]
  ])('lists and picks %s', (testId, target) => {
    mockConnection = connected({ lists: offering });
    renderCatalog();

    expect(screen.getByText('Resources (2)')).toBeInTheDocument();
    expect(screen.getByText('Prompts (1)')).toBeInTheDocument();
    expect(screen.queryByText(/^Tools/)).toBeNull();

    fireEvent.click(screen.getByTestId(testId));

    expect(dispatched()).toEqual([{ type: 'target', itemUid: 'item1', target }]);
  });

  it('shows saved resource and prompt calls while disconnected, and opens them', () => {
    mockConnection = undefined;
    renderCatalog(itemWith([
      call('r', 'read first', { type: 'resource', name: '', uri: 'notes://one' }),
      call('p', 'hello Ann', { type: 'prompt', name: 'greet' })
    ]));

    expect(screen.getByText('Resources')).toBeInTheDocument();
    expect(screen.getByText('Prompts')).toBeInTheDocument();
    fireEvent.click(screen.getByText('read first'));

    expect(dispatched()[0]).toEqual({ type: 'target', itemUid: 'item1', target: { callUid: 'r' } });
  });

  it('says so when the server offers nothing', () => {
    mockConnection = connected({ lists: { tools: [], resources: [], resourceTemplates: [], prompts: [] } });
    renderCatalog();

    expect(screen.getByText('The server lists no tools, resources or prompts')).toBeInTheDocument();
  });

  it('shows which lists failed', () => {
    mockConnection = connected({ lists: { tools: [], errors: [{ kind: 'tools', message: 'timed out' }] } });
    renderCatalog();

    expect(screen.getByTestId('mcp-list-error').textContent).toBe('Could not list tools: timed out');
  });

  it('offers a refresh when the server\'s lists have changed', () => {
    mockConnection = connected({ lists: { tools, stale: true } });
    renderCatalog();

    fireEvent.click(screen.getByTestId('mcp-refresh'));

    expect(dispatched()).toEqual([{ type: 'refresh', itemUid: 'item1' }]);
  });
});
