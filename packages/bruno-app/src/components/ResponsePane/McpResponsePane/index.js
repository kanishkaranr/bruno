import React from 'react';
import { useSelector } from 'react-redux';
import StyledWrapper from './StyledWrapper';

const detailsOf = ({ code, status, exitCode, data, stderr }) => [
  status && `HTTP status ${status}`,
  code !== undefined && `Code ${code}`,
  exitCode !== undefined && `Exit code ${exitCode}`,
  data !== undefined && (typeof data === 'string' ? data : JSON.stringify(data, null, 2)),
  stderr
].filter(Boolean);

const McpResponsePane = ({ item }) => {
  const connection = useSelector((state) => state.mcp[item.uid]);
  const { status = 'disconnected', error, session } = connection || {};

  return (
    <StyledWrapper className="h-full overflow-auto px-4" data-testid="mcp-response-pane">
      {status === 'error' && error && (
        <div data-testid="mcp-error">
          <p className="error-message">{error.message}</p>
          {detailsOf(error).map((detail, index) => (
            <pre key={index}>{detail}</pre>
          ))}
        </div>
      )}
      {status === 'connecting' && <p className="muted">Connecting…</p>}
      {status === 'disconnected' && <p className="muted">Connect to see what the server offers.</p>}
      {status === 'connected' && session && (
        <p data-testid="mcp-server-info">
          Connected to {session.serverInfo?.name} {session.serverInfo?.version}
          <span className="muted"> · protocol {session.protocolVersion}</span>
        </p>
      )}
    </StyledWrapper>
  );
};

export default McpResponsePane;
