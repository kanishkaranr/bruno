import React, { useMemo, useState } from 'react';
import McpErrorDetails from '../McpErrorDetails';

const MAX_RESULT_BYTES = 1048576;
const PREVIEW_CHARS = 100000;

const renderBlock = (block, index) => {
  if (block?.type === 'text') return <pre key={index}>{block.text}</pre>;

  const source = `data:${block?.mimeType};base64,${block?.data}`;
  if (block?.type === 'image') return <img key={index} src={source} alt="Returned by the server" />;
  if (block?.type === 'audio') return <audio key={index} src={source} controls />;

  return <pre key={index}>{JSON.stringify(block, null, 2)}</pre>;
};

const McpResult = ({ response }) => {
  const [isRaw, setIsRaw] = useState(false);
  const { running, error, result, durationMs } = response;

  const { raw, bytes } = useMemo(() => {
    const compact = JSON.stringify(result) ?? '';
    return { raw: JSON.stringify(result, null, 2) ?? '', bytes: new Blob([compact]).size };
  }, [result]);

  if (running) return <p className="muted">Waiting for the server…</p>;
  if (error) return <McpErrorDetails error={error} />;

  const content = Array.isArray(result?.content) ? result.content : [];
  const isInputRequired = result?.resultType === 'input_required';
  const isTooLarge = bytes > MAX_RESULT_BYTES;
  const canFormat = !isInputRequired && !isTooLarge && (content.length > 0 || result?.structuredContent !== undefined);

  return (
    <div data-testid="mcp-result">
      <div className="status">
        {result?.isError && (
          <span className="failed" data-testid="mcp-failed">
            Failed
          </span>
        )}
        <span className="muted" data-testid="mcp-duration">
          {durationMs} ms
        </span>
        {canFormat && (
          <button type="button" className="link" data-testid="mcp-result-raw" onClick={() => setIsRaw(!isRaw)}>
            {isRaw ? 'Formatted' : 'Raw'}
          </button>
        )}
      </div>

      {isInputRequired && (
        <p className="notice" data-testid="mcp-input-required">
          The server asked for more input, which Bruno cannot give yet.
        </p>
      )}
      {isTooLarge && (
        <p className="notice" data-testid="mcp-truncated">
          This response is {bytes} bytes. Showing the first {PREVIEW_CHARS} characters.
        </p>
      )}

      {canFormat && !isRaw ? (
        <>
          {content.map(renderBlock)}
          {result.structuredContent !== undefined && (
            <>
              <h4>Structured content</h4>
              <pre>{JSON.stringify(result.structuredContent, null, 2)}</pre>
            </>
          )}
        </>
      ) : (
        <pre>{isTooLarge ? raw.slice(0, PREVIEW_CHARS) : raw}</pre>
      )}
    </div>
  );
};

export default McpResult;
