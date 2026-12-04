import React from 'react';
import Modal from 'components/Modal';
import Portal from 'ui/Portal';
import Button from 'ui/Button';
import StyledWrapper from './StyledWrapper';

const none = <span className="muted">None</span>;

/** Shows what a stdio server would run, and asks before Bruno runs it. */
const McpApprovalModal = ({ approval: { command, args, cwd, env }, onApprove, onCancel }) => {
  const entries = Object.entries(env);

  return (
    <Portal>
      {/* No confirm handler: Enter must never allow a program by accident. */}
      <Modal size="md" title="Run this command?" handleCancel={onCancel} handleConfirm={null} hideFooter dataTestId="mcp-approval">
        <StyledWrapper>
          <p className="mb-3">This request starts a program on your computer.</p>
          <dl className="flex flex-col gap-2">
            <div>
              <dt>Command</dt>
              <dd><code data-testid="mcp-approval-command">{command}</code></dd>
            </div>
            <div>
              <dt>Arguments</dt>
              <dd>
                {args.length
                  ? args.map((arg, index) => (
                      <div key={index}><code data-testid="mcp-approval-arg">{arg || '""'}</code></div>
                    ))
                  : none}
              </dd>
            </div>
            <div>
              <dt>Working directory</dt>
              <dd><code data-testid="mcp-approval-cwd">{cwd}</code></dd>
            </div>
            <div>
              <dt>Environment variables</dt>
              <dd>
                {entries.length ? (
                  <table data-testid="mcp-approval-env">
                    <tbody>
                      {entries.map(([name, value]) => (
                        <tr key={name}>
                          <td className="pr-4">{name}</td>
                          <td>{value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : none}
              </dd>
            </div>
          </dl>
          <p className="muted mt-3">Approval covers this command, not the contents of the files it runs.</p>
          <p className="warning mt-2" data-testid="mcp-approval-warning">
            Programs such as npx can also run files and read settings from the working directory. Approve only if you trust this collection.
          </p>
          <div className="flex justify-end gap-2 mt-4">
            <Button color="secondary" variant="ghost" size="sm" data-testid="mcp-approval-cancel" onClick={onCancel}>
              Cancel
            </Button>
            <Button size="sm" data-testid="mcp-approval-approve" onClick={onApprove}>
              Approve and run
            </Button>
          </div>
        </StyledWrapper>
      </Modal>
    </Portal>
  );
};

export default McpApprovalModal;
