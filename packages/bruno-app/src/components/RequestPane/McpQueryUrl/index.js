import React, { useMemo } from 'react';
import get from 'lodash/get';
import isEqual from 'lodash/isEqual';
import { useDispatch, useSelector } from 'react-redux';
import { IconCaretDown, IconDeviceFloppy } from '@tabler/icons';
import SingleLineEditor from 'components/SingleLineEditor/index';
import McpApprovalModal from 'components/RequestPane/McpApprovalModal';
import { updateMcpConfig } from 'providers/ReduxStore/slices/collections';
import { saveRequest } from 'providers/ReduxStore/slices/collections/actions';
import { approveMcp, connectMcp, disconnectMcp, dismissMcpApproval, getConnectionSettings } from 'providers/ReduxStore/slices/mcp';
import { useTheme } from 'providers/Theme';
import { hasRequestChanges } from 'utils/collections';
import Button from 'ui/Button';
import MenuDropdown from 'ui/MenuDropdown';
import StyledWrapper from './StyledWrapper';

const TRANSPORTS = {
  http: { label: 'HTTP', field: 'url', placeholder: 'https://example.com/mcp' },
  stdio: { label: 'stdio', field: 'command', placeholder: 'Command that starts the server' }
};

const BUTTON_LABELS = { connecting: 'Cancel', connected: 'Disconnect' };

const McpQueryUrl = ({ item, collection }) => {
  const dispatch = useDispatch();
  const { theme, displayedTheme } = useTheme();
  const status = useSelector((state) => state.mcp[item.uid]?.status);
  const connectedSettings = useSelector((state) => state.mcp[item.uid]?.connectedSettings);
  const approval = useSelector((state) => state.mcp[item.uid]?.approval);
  const hasChanges = useMemo(() => hasRequestChanges(item), [item]);

  const transport = get(item, `${item.draft ? 'draft.' : ''}request.transport`, 'http');
  const { field, placeholder } = TRANSPORTS[transport];
  const address = get(item, `${item.draft ? 'draft.' : ''}request.${field}`, '');
  const isLive = status === 'connected' || status === 'connecting';
  const needsReconnect = isLive && !isEqual(connectedSettings, getConnectionSettings(item));

  const update = (patch) => dispatch(updateMcpConfig({ itemUid: item.uid, collectionUid: collection.uid, patch }));
  const save = () => dispatch(saveRequest(item.uid, collection.uid));
  const connect = () => {
    if (!isLive) dispatch(connectMcp(item, collection.uid));
  };
  const toggleConnection = () => (isLive ? dispatch(disconnectMcp(item.uid)) : connect());

  const transportItems = Object.entries(TRANSPORTS).map(([id, { label }]) => ({
    id,
    label,
    onClick: () => update({ transport: id })
  }));

  return (
    <StyledWrapper>
      <div className="flex items-center h-full">
        <div className="input-container flex items-center flex-1 min-w-0 h-full">
          <span className="method-mcp text-xs font-medium px-[10px]">MCP</span>
          <MenuDropdown items={transportItems} selectedItemId={transport} placement="bottom-start" data-testid="mcp-transport">
            <button type="button" className="transport flex items-center gap-1" data-testid="mcp-transport">
              {TRANSPORTS[transport].label}
              <IconCaretDown size={12} strokeWidth={2} />
            </button>
          </MenuDropdown>
          <div className="flex-1 min-w-0 h-full flex items-center" data-testid="mcp-address">
            <SingleLineEditor
              value={address}
              onChange={(value) => update({ [field]: transport === 'http' ? value.trim() : value })}
              onSave={save}
              onRun={connect}
              placeholder={placeholder}
              className="w-full"
              theme={displayedTheme}
              collection={collection}
              item={item}
            />
          </div>
          {needsReconnect && (
            <span className="notice text-xs mx-2" data-testid="mcp-reconnect-notice">
              Reconnect to apply changes
            </span>
          )}
          <button
            type="button"
            className="mx-3"
            title="Save"
            data-testid="save-request-button"
            disabled={!hasChanges}
            onClick={save}
          >
            <IconDeviceFloppy
              color={hasChanges ? theme.draftColor : theme.requestTabs.icon.color}
              strokeWidth={1.5}
              size={20}
            />
          </button>
          {status === 'connected' && <div className="connection-status-strip" data-testid="mcp-connected-strip"></div>}
        </div>
        <Button size="sm" color="primary" className="ml-2" data-testid="mcp-connect" onClick={toggleConnection}>
          {BUTTON_LABELS[status] || 'Connect'}
        </Button>
      </div>
      {approval && (
        <McpApprovalModal
          approval={approval}
          onApprove={() => dispatch(approveMcp(item, collection.uid))}
          onCancel={() => dispatch(dismissMcpApproval({ itemUid: item.uid }))}
        />
      )}
    </StyledWrapper>
  );
};

export default McpQueryUrl;
