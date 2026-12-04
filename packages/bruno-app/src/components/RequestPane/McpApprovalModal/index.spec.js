import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpApprovalModal from './index';

jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: (selector) => selector({ app: { preferences: {} } })
}));

const approval = {
  command: 'npx',
  args: ['-y', 'a server', ''],
  cwd: '/work/api',
  env: { TOKEN: '••••••', DEBUG: '1' }
};

const renderModal = (props) => {
  const onApprove = jest.fn();
  const onCancel = jest.fn();
  render(
    <ThemeProvider>
      <McpApprovalModal approval={{ ...approval, ...props }} onApprove={onApprove} onCancel={onCancel} />
    </ThemeProvider>
  );
  return { onApprove, onCancel };
};

describe('McpApprovalModal', () => {
  it('shows what will run, one argument per line', () => {
    renderModal();

    expect(screen.getByTestId('mcp-approval-command').textContent).toBe('npx');
    expect(screen.getAllByTestId('mcp-approval-arg').map((arg) => arg.textContent)).toEqual(['-y', 'a server', '""']);
    expect(screen.getByTestId('mcp-approval-cwd').textContent).toBe('/work/api');
    expect(screen.getByTestId('mcp-approval-env').textContent).toBe('TOKEN••••••DEBUG1');
    expect(screen.getByText('Approval covers this command, not the contents of the files it runs.')).toBeTruthy();
  });

  it('warns that a program can use what is in the working directory', () => {
    renderModal();

    expect(screen.getByTestId('mcp-approval-warning').textContent).toBe(
      'Programs such as npx can also run files and read settings from the working directory. Approve only if you trust this collection.'
    );
  });

  it('says when there are no arguments or environment variables', () => {
    renderModal({ args: [], env: {} });

    expect(screen.queryAllByTestId('mcp-approval-arg')).toHaveLength(0);
    expect(screen.getAllByText('None')).toHaveLength(2);
  });

  it('approves only through its button, never on Enter elsewhere in the dialog', () => {
    const { onApprove } = renderModal();

    fireEvent.keyDown(screen.getByTestId('mcp-approval-cancel'), { keyCode: 13 });
    fireEvent.keyDown(screen.getByTestId('mcp-approval-command'), { keyCode: 13 });
    expect(onApprove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('mcp-approval-approve'));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });
});
