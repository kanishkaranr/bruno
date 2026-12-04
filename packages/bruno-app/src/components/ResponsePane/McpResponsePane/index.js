import React from 'react';
import find from 'lodash/find';
import { useDispatch, useSelector } from 'react-redux';
import { updateResponsePaneTab } from 'providers/ReduxStore/slices/tabs';
import SegmentedControl from 'ui/SegmentedControl';
import { MCP_MAX_ENTRIES } from 'utils/common/constants';
import { getMcpTarget } from 'utils/mcp/calls';
import McpErrorDetails from './McpErrorDetails';
import McpMessages from './McpMessages';
import McpResult from './McpResult';
import StyledWrapper from './StyledWrapper';

const TABS = ['response', 'messages', 'logs'].map((value) => ({
  'value': value,
  'label': value[0].toUpperCase() + value.slice(1),
  'data-testid': `mcp-tab-${value}`
}));

const McpResponsePane = ({ item }) => {
  const dispatch = useDispatch();
  const connection = useSelector((state) => state.mcp[item.uid]);
  const storedTab = useSelector((state) => find(state.tabs.tabs, { uid: item.uid })?.responsePaneTab);
  const tab = TABS.some(({ value }) => value === storedTab) ? storedTab : 'response';

  const { status = 'disconnected', error, session, messages = [], logs = [], responses = {} } = connection || {};
  const targetKey = getMcpTarget(item, connection)?.key;
  const response = responses[targetKey];

  const renderResponse = () => (
    <>
      {status === 'error' && error && <McpErrorDetails error={error} />}
      {status === 'connecting' && <p className="muted">Connecting…</p>}
      {response && <McpResult key={`${targetKey}:${response.callId}`} response={response} />}
      {!response && status === 'disconnected' && <p className="muted">Connect to see what the server offers.</p>}
      {!response && status === 'connected' && session && (
        <p data-testid="mcp-server-info">
          Connected to {session.serverInfo?.name} {session.serverInfo?.version}
          <span className="muted"> · protocol {session.protocolVersion}</span>
        </p>
      )}
    </>
  );

  const renderLogs = () => {
    if (!logs.length) return <p className="muted">A stdio server's error output appears here.</p>;
    return (
      <>
        {logs.length === MCP_MAX_ENTRIES && <p className="notice">Older output was dropped</p>}
        <pre data-testid="mcp-logs">{logs.join('')}</pre>
      </>
    );
  };

  return (
    <StyledWrapper className="flex flex-col h-full px-4" data-testid="mcp-response-pane">
      <div className="tabs">
        <SegmentedControl
          value={tab}
          onChange={(value) => dispatch(updateResponsePaneTab({ uid: item.uid, responsePaneTab: value }))}
          ariaLabel="Response view"
          items={TABS}
        />
      </div>
      <div className="content">
        {tab === 'response' && renderResponse()}
        {tab === 'messages' && <McpMessages messages={messages} />}
        {tab === 'logs' && renderLogs()}
      </div>
    </StyledWrapper>
  );
};

export default McpResponsePane;
