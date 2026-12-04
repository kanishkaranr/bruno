import { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { isElectron } from 'utils/common/platform';
import { mcpStatusChanged, mcpMessageReceived, mcpLogReceived, mcpListChanged } from 'providers/ReduxStore/slices/mcp';

const useMcpEventListeners = () => {
  const dispatch = useDispatch();

  useEffect(() => {
    if (!isElectron()) {
      return () => {};
    }

    const { ipcRenderer } = window;
    const listeners = [
      ipcRenderer.on('main:mcp:status', (itemUid, collectionUid, { status, error }) => {
        dispatch(mcpStatusChanged({ itemUid, status, error }));
      }),
      ipcRenderer.on('main:mcp:message', (itemUid, collectionUid, entry) => {
        dispatch(mcpMessageReceived({ itemUid, entry }));
      }),
      ipcRenderer.on('main:mcp:log', (itemUid, collectionUid, { text }) => {
        dispatch(mcpLogReceived({ itemUid, text }));
      }),
      ipcRenderer.on('main:mcp:list-changed', (itemUid) => {
        dispatch(mcpListChanged({ itemUid }));
      })
    ];

    return () => listeners.forEach((remove) => remove());
  }, [dispatch]);
};

export default useMcpEventListeners;
