import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpArguments from './McpArguments';
import McpWorkingDirectory from './McpWorkingDirectory';

const mockDispatch = jest.fn((action) => (typeof action === 'function' ? action() : action));
let mockChosenDirectory;

jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector({ app: { preferences: {} } })
}));

jest.mock('components/SingleLineEditor/index', () => ({ value, onChange }) => (
  <input data-testid="editor" value={value} onChange={(event) => onChange(event.target.value)} />
));

jest.mock('providers/ReduxStore/slices/collections', () => ({
  updateMcpConfig: (payload) => ({ type: 'update', ...payload })
}));

jest.mock('providers/ReduxStore/slices/collections/actions', () => ({
  saveRequest: jest.fn(),
  sendRequest: jest.fn(),
  browseDirectory: () => () => Promise.resolve(mockChosenDirectory)
}));

const collection = { uid: 'col1', pathname: '/work/api' };
const makeItem = (request) => ({ uid: 'item1', request: { transport: 'stdio', args: [], cwd: '', ...request } });
const renderWith = (Component, request) => render(
  <ThemeProvider>
    <Component item={makeItem(request)} collection={collection} />
  </ThemeProvider>
);
const patches = () => mockDispatch.mock.calls.map(([action]) => action.patch).filter(Boolean);
const editors = () => screen.queryAllByTestId('editor');

beforeEach(() => mockDispatch.mockClear());

describe('McpArguments', () => {
  it('adds, edits and removes arguments, keeping their boundaries', () => {
    renderWith(McpArguments, { args: ['-y', 'a b'] });
    expect(editors().map((editor) => editor.value)).toEqual(['-y', 'a b']);

    fireEvent.click(screen.getByTestId('mcp-arg-add'));
    fireEvent.change(editors()[1], { target: { value: 'c d ' } });
    fireEvent.click(screen.getAllByTestId('mcp-arg-remove')[0]);

    expect(patches()).toEqual([{ args: ['-y', 'a b', ''] }, { args: ['-y', 'c d '] }, { args: ['a b'] }]);
  });
});

describe('McpWorkingDirectory', () => {
  const browse = () => fireEvent.click(screen.getByTestId('mcp-cwd-browse'));

  it('edits the directory', () => {
    renderWith(McpWorkingDirectory, { cwd: 'server' });
    expect(editors()[0].value).toBe('server');

    fireEvent.change(editors()[0], { target: { value: 'tools' } });

    expect(patches()).toEqual([{ cwd: 'tools' }]);
  });

  it.each([
    ['/work/api/servers/notes', 'servers/notes'],
    ['/work/api', ''],
    ['/work/other', '/work/other']
  ])('stores the chosen folder %s as %j, so that it works for others who clone the collection', async (chosen, stored) => {
    mockChosenDirectory = chosen;
    renderWith(McpWorkingDirectory);

    browse();

    await waitFor(() => expect(patches()).toEqual([{ cwd: stored }]));
  });

  it('changes nothing when the folder picker is cancelled', async () => {
    mockChosenDirectory = false;
    renderWith(McpWorkingDirectory, { cwd: 'server' });

    browse();
    await Promise.resolve();

    expect(patches()).toEqual([]);
  });
});
