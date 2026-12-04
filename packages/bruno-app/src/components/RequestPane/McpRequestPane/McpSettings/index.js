import React from 'react';
import get from 'lodash/get';
import { useDispatch } from 'react-redux';
import { updateItemSettings } from 'providers/ReduxStore/slices/collections';
import StyledWrapper from './StyledWrapper';

const McpSettings = ({ item, collection }) => {
  const dispatch = useDispatch();
  const timeout = get(item.draft || item, 'settings.timeout', 30000);

  const update = (event) =>
    dispatch(updateItemSettings({
      itemUid: item.uid,
      collectionUid: collection.uid,
      settings: { timeout: Number(event.target.value) }
    }));

  return (
    <StyledWrapper>
      <label htmlFor="mcp-timeout">Timeout (ms)</label>
      <input
        id="mcp-timeout"
        data-testid="mcp-timeout"
        type="number"
        min="0"
        className="mousetrap"
        value={timeout}
        onChange={update}
      />
      <p>0 uses the default of 30000.</p>
    </StyledWrapper>
  );
};

export default McpSettings;
