import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpQueryUrl from './index';

const mockDispatch = jest.fn();
let mockConnection;

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector({ mcp: mockConnection ? { item1: mockConnection } : {}, app: { preferences: {} } })
}));

jest.mock('components/SingleLineEditor/index', () => ({ value, onChange }) => (
  <input data-testid="address" value={value} onChange={(event) => onChange(event.target.value)} />
));

jest.mock('providers/ReduxStore/slices/mcp', () => ({
  connectMcp: jest.fn((item) => ({ type: 'connect', itemUid: item.uid })),
  disconnectMcp: jest.fn((itemUid) => ({ type: 'disconnect', itemUid })),
  getConnectionSettings: (item) => ({ ...(item.draft || item).request })
}));

jest.mock('providers/ReduxStore/slices/collections', () => ({
  updateMcpConfig: (payload) => ({ type: 'update', ...payload })
}));

jest.mock('providers/ReduxStore/slices/collections/actions', () => ({ saveRequest: jest.fn() }));

const item = { uid: 'item1', request: { transport: 'http', url: 'https://mcp.test', command: 'npx' } };

const renderUrlBar = (shown = item) => render(
  <ThemeProvider>
    <McpQueryUrl item={shown} collection={{ uid: 'col1' }} />
  </ThemeProvider>
);

const button = () => screen.getByTestId('mcp-connect');

describe('McpQueryUrl', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockConnection = undefined;
  });

  it('does not connect until asked', () => {
    renderUrlBar();

    expect(mockDispatch).not.toHaveBeenCalled();
    expect(button().textContent).toBe('Connect');

    fireEvent.click(button());

    expect(mockDispatch).toHaveBeenCalledWith({ type: 'connect', itemUid: 'item1' });
  });

  it.each([
    ['connecting', 'Cancel'],
    ['connected', 'Disconnect']
  ])('ends a %s connection', (status, label) => {
    mockConnection = { status };
    renderUrlBar();

    expect(button().textContent).toBe(label);
    fireEvent.click(button());

    expect(mockDispatch).toHaveBeenCalledWith({ type: 'disconnect', itemUid: 'item1' });
  });

  it('edits the address of an HTTP server and the command of a stdio one', () => {
    renderUrlBar();
    fireEvent.change(screen.getByTestId('address'), { target: { value: 'https://other.test' } });

    expect(mockDispatch).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { url: 'https://other.test' } }));
  });

  it('shows and edits the command for stdio', () => {
    renderUrlBar({ ...item, request: { ...item.request, transport: 'stdio' } });

    expect(screen.getByTestId('address').value).toBe('npx');
    fireEvent.change(screen.getByTestId('address'), { target: { value: 'node' } });

    expect(mockDispatch).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { command: 'node' } }));
  });

  it('says to reconnect once the settings differ from the live connection', () => {
    mockConnection = { status: 'connected', connectedSettings: { ...item.request } };
    const { unmount } = renderUrlBar();
    expect(screen.queryByTestId('mcp-reconnect-notice')).toBeNull();
    unmount();

    renderUrlBar({ ...item, draft: { request: { ...item.request, url: 'https://edited.test' } } });

    expect(screen.getByTestId('mcp-reconnect-notice').textContent).toBe('Reconnect to apply changes');
  });
});
