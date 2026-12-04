import React from 'react';

const detailsOf = ({ code, status, exitCode, data, stderr }) => [
  status && `HTTP status ${status}`,
  code !== undefined && `Code ${code}`,
  exitCode !== undefined && `Exit code ${exitCode}`,
  data !== undefined && (typeof data === 'string' ? data : JSON.stringify(data, null, 2)),
  stderr
].filter(Boolean);

const McpErrorDetails = ({ error }) => (
  <div data-testid="mcp-error">
    <p className="error-message">{error.message}</p>
    {detailsOf(error).map((detail, index) => (
      <pre key={index}>{detail}</pre>
    ))}
  </div>
);

export default McpErrorDetails;
