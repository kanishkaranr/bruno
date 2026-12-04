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
  approveMcp: jest.fn((item) => ({ type: 'approve', itemUid: item.uid })),
  dismissMcpApproval: jest.fn((payload) => ({ type: 'dismiss', ...payload })),
  getConnectionSettings: (item) => ({ ...(item.draft || item).request })
}));

jest.mock('components/RequestPane/McpApprovalModal', () => ({ approval, onApprove, onCancel }) => (
  <div data-testid="approval">
    {approval.command}
    <button type="button" onClick={onApprove}>yes</button>
    <button type="button" onClick={onCancel}>no</button>
  </div>
));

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

  it('shows no approval dialog unless one is wanted', () => {
    renderUrlBar();
    expect(screen.queryByTestId('approval')).toBeNull();
  });

  it('passes the answer to the approval on', () => {
    mockConnection = { status: 'disconnected', approval: { command: 'node' } };
    renderUrlBar();

    expect(screen.getByTestId('approval').textContent).toContain('node');
    fireEvent.click(screen.getByText('yes'));
    expect(mockDispatch).toHaveBeenLastCalledWith({ type: 'approve', itemUid: 'item1' });
    fireEvent.click(screen.getByText('no'));
    expect(mockDispatch).toHaveBeenLastCalledWith({ type: 'dismiss', itemUid: 'item1' });
  });

  it('lets a command path contain spaces', () => {
    renderUrlBar({ ...item, request: { ...item.request, transport: 'stdio' } });

    fireEvent.change(screen.getByTestId('address'), { target: { value: '/opt/My ' } });

    expect(mockDispatch).toHaveBeenLastCalledWith(expect.objectContaining({ patch: { command: '/opt/My ' } }));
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
