import React, { useState } from 'react';
import { MCP_MAX_ENTRIES } from 'utils/common/constants';

const DIRECTIONS = {
  sent: { arrow: '↑', label: 'Sent' },
  received: { arrow: '↓', label: 'Received' }
};

const nameOf = (message) => {
  if (!message || typeof message !== 'object') return 'message';
  return message.method || (message.error ? 'error' : 'result');
};

const McpMessages = ({ messages }) => {
  // Held by entry, not position: positions shift once old messages are dropped.
  const [open, setOpen] = useState(null);

  if (!messages.length) return <p className="muted">Messages to and from the server appear here.</p>;

  return (
    <>
      {messages.length === MCP_MAX_ENTRIES && <p className="notice">Showing the last {MCP_MAX_ENTRIES} messages</p>}
      <ul>
        {messages.map((entry, index) => {
          const { direction, message, truncated, timestamp } = entry;

          return (
            <li key={index} data-testid="mcp-message">
              <button type="button" className="message" onClick={() => setOpen(open === entry ? null : entry)}>
                <span aria-label={DIRECTIONS[direction].label}>{DIRECTIONS[direction].arrow}</span>
                <span>{nameOf(message)}</span>
                {message?.id !== undefined && <span className="muted">#{message.id}</span>}
                {truncated && <span className="notice">Cut at 1 MiB</span>}
                <span className="time muted">{new Date(timestamp).toLocaleTimeString()}</span>
              </button>
              {open === entry && <pre>{typeof message === 'string' ? message : JSON.stringify(message, null, 2)}</pre>}
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default McpMessages;
