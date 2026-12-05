import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpResponsePane from './index';

const mockDispatch = jest.fn();
let mockConnection;
let mockTab;

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector({
    mcp: mockConnection ? { item1: mockConnection } : {},
    tabs: { tabs: [{ uid: 'item1', responsePaneTab: mockTab }] },
    app: { preferences: {} }
  })
}));

jest.mock('providers/ReduxStore/slices/mcp', () => ({}));
jest.mock('providers/ReduxStore/slices/tabs', () => ({
  updateResponsePaneTab: (payload) => ({ type: 'tab', ...payload })
}));

const item = { uid: 'item1', request: { body: { mode: 'mcp', mcp: [] } } };
const connection = (response, patch) => ({
  status: 'connected',
  session: { serverInfo: { name: 'notes', version: '1' }, protocolVersion: '2025-06-18' },
  target: { toolName: 'echo' },
  drafts: {},
  lists: { tools: [] },
  responses: response ? { 'tool:echo': response } : {},
  messages: [],
  logs: [],
  ...patch
});
const answered = (result) => connection({ running: false, result, durationMs: 12 });

const renderPane = () => render(
  <ThemeProvider>
    <McpResponsePane item={item} />
  </ThemeProvider>
);
const result = () => screen.getByTestId('mcp-result');

describe('McpResponsePane', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockTab = 'response';
    mockConnection = undefined;
  });

  it('shows the connection error with its details', () => {
    mockConnection = { status: 'error', error: { message: 'Server exited', exitCode: 3, stderr: 'boom' } };
    renderPane();

    expect(screen.getByTestId('mcp-error')).toHaveTextContent('Server exitedExit code 3boom');
  });

  it('describes the server before anything is sent', () => {
    mockConnection = connection();
    renderPane();

    expect(screen.getByTestId('mcp-server-info')).toHaveTextContent('Connected to notes 1');
  });

  it('shows text, structured content and how long the call took', () => {
    mockConnection = answered({ content: [{ type: 'text', text: 'hello' }], structuredContent: { total: 3 } });
    renderPane();

    expect(result()).toHaveTextContent('hello');
    expect(result()).toHaveTextContent('"total": 3');
    expect(screen.getByTestId('mcp-duration').textContent).toBe('12 ms');
    expect(screen.queryByTestId('mcp-failed')).toBeNull();
  });

  it('warns about a reply that does not match the output schema, and still shows it', () => {
    mockConnection = connection({
      running: false,
      result: { content: [{ type: 'text', text: 'three' }] },
      durationMs: 12,
      schemaError: 'data/total must be number'
    });
    renderPane();

    expect(screen.getByTestId('mcp-schema-error')).toHaveTextContent('Output schema warning: data/total must be number');
    expect(result()).toHaveTextContent('three');
  });

  it('marks a tool result with isError as failed', () => {
    mockConnection = answered({ content: [{ type: 'text', text: 'nope' }], isError: true });
    renderPane();

    expect(screen.getByTestId('mcp-failed')).toBeInTheDocument();
    expect(result()).toHaveTextContent('nope');
  });

  it('shows images, and names content it cannot draw', () => {
    mockConnection = answered({
      content: [
        { type: 'image', mimeType: 'image/png', data: 'aGk=' },
        { type: 'resource_link', uri: 'notes://one', name: 'one' }
      ]
    });
    renderPane();

    expect(screen.getByRole('img').getAttribute('src')).toBe('data:image/png;base64,aGk=');
    expect(result()).toHaveTextContent('notes://one');
  });

  it('shows the result as received on request', () => {
    mockConnection = answered({ content: [{ type: 'text', text: 'hello' }], extra: 'kept' });
    renderPane();

    expect(result()).not.toHaveTextContent('"extra"');
    fireEvent.click(screen.getByTestId('mcp-result-raw'));

    expect(result()).toHaveTextContent('"extra": "kept"');
  });

  it('says Bruno cannot answer a request for more input', () => {
    mockConnection = answered({ resultType: 'input_required', requestState: 'abc' });
    renderPane();

    expect(screen.getByTestId('mcp-input-required')).toBeInTheDocument();
    expect(result()).toHaveTextContent('"requestState": "abc"');
  });

  it('previews a result over 1 MiB and says what was cut', () => {
    mockConnection = answered({ content: [{ type: 'text', text: 'x'.repeat(1048576) }] });
    renderPane();

    expect(screen.getByTestId('mcp-truncated')).toHaveTextContent('Showing the first 100000 characters');
    expect(result().textContent.length).toBeLessThan(101000);
  });

  it('shows a call that is running, and one that failed', () => {
    mockConnection = connection({ running: true });
    const { unmount } = renderPane();
    expect(screen.getByText('Waiting for the server…')).toBeInTheDocument();
    unmount();

    mockConnection = connection({ running: false, error: { message: 'Invalid params', code: -32602 } });
    renderPane();

    expect(screen.getByTestId('mcp-error')).toHaveTextContent('Invalid paramsCode -32602');
  });

  it('switches tabs', () => {
    mockConnection = connection();
    renderPane();

    fireEvent.click(screen.getByTestId('mcp-tab-messages'));

    expect(mockDispatch).toHaveBeenCalledWith({ type: 'tab', uid: 'item1', responsePaneTab: 'messages' });
  });

  it('lists protocol messages and opens one', () => {
    mockTab = 'messages';
    mockConnection = connection(undefined, {
      messages: [
        { direction: 'sent', message: { id: 1, method: 'tools/list' }, truncated: false, timestamp: 0 },
        { direction: 'received', message: '{"id":1,"result":', truncated: true, timestamp: 1 }
      ]
    });
    renderPane();
    const [sent, received] = screen.getAllByTestId('mcp-message');

    expect(sent).toHaveTextContent('tools/list');
    expect(sent.textContent).not.toContain('"method"');
    fireEvent.click(sent.querySelector('button'));
    expect(sent).toHaveTextContent('"method": "tools/list"');

    fireEvent.click(received.querySelector('button'));
    expect(received).toHaveTextContent('Cut at 1 MiB');
    expect(received).toHaveTextContent('{"id":1,"result":');
  });

  it('says when older messages and logs were dropped', () => {
    mockTab = 'messages';
    const message = { direction: 'sent', message: { method: 'ping' }, truncated: false, timestamp: 0 };
    mockConnection = connection(undefined, { messages: Array.from({ length: 500 }, () => ({ ...message })) });
    const { unmount } = renderPane();
    expect(screen.getByText('Showing the last 500 messages')).toBeInTheDocument();
    unmount();

    mockTab = 'logs';
    mockConnection = connection(undefined, { logs: ['starting\n', 'ready\n'] });
    renderPane();

    expect(screen.getByTestId('mcp-logs').textContent).toBe('starting\nready\n');
  });

  it('shows the contents of a resource', () => {
    mockConnection = answered({
      contents: [
        { uri: 'notes://one', mimeType: 'text/plain', text: 'Buy milk' },
        { uri: 'notes://pic', mimeType: 'image/png', blob: 'aGk=' },
        { uri: 'notes://zip', mimeType: 'application/zip', blob: 'aGk=' }
      ]
    });
    renderPane();

    expect(result()).toHaveTextContent('notes://one');
    expect(result()).toHaveTextContent('Buy milk');
    expect(result().querySelector('img').getAttribute('src')).toBe('data:image/png;base64,aGk=');
    expect(result()).toHaveTextContent('Binary content (application/zip)');
    expect(screen.getByTestId('mcp-result-raw')).toBeInTheDocument();
  });

  it('shows the messages of a prompt with who says them', () => {
    mockConnection = answered({
      description: 'A greeting',
      messages: [
        { role: 'user', content: { type: 'text', text: 'Say hello to Ann' } },
        { role: 'assistant', content: { type: 'resource', resource: { uri: 'notes://one', text: 'Buy milk' } } }
      ]
    });
    renderPane();

    expect(result()).toHaveTextContent('A greeting');
    expect(result()).toHaveTextContent('userSay hello to Ann');
    expect(result()).toHaveTextContent('assistantnotes://oneBuy milk');
  });
});
