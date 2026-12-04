import React from 'react';
import get from 'lodash/get';
import { useDispatch } from 'react-redux';
import EditableTable from 'components/EditableTable';
import SingleLineEditor from 'components/SingleLineEditor/index';
import { updateMcpConfig } from 'providers/ReduxStore/slices/collections';
import { saveRequest, sendRequest } from 'providers/ReduxStore/slices/collections/actions';
import { useTheme } from 'providers/Theme';
import StyledWrapper from '../StyledWrapper';

const McpEnvironment = ({ item, collection }) => {
  const dispatch = useDispatch();
  const { storedTheme } = useTheme();
  const env = get(item.draft || item, 'request.env', []);

  const columns = [
    { key: 'name', name: 'Name', isKeyField: true, placeholder: 'Name', width: '30%' },
    {
      key: 'value',
      name: 'Value',
      placeholder: 'Value',
      render: ({ value, onChange }) => (
        <SingleLineEditor
          value={value || ''}
          onChange={onChange}
          onSave={() => dispatch(saveRequest(item.uid, collection.uid))}
          onRun={() => dispatch(sendRequest(item, collection.uid))}
          placeholder={value ? '' : 'Value'}
          theme={storedTheme}
          collection={collection}
          item={item}
        />
      )
    }
  ];

  return (
    <StyledWrapper className="w-full">
      <p className="muted mb-2">The program gets these on top of a small default environment, not all of Bruno's.</p>
      <EditableTable
        tableId="mcp-env"
        testId="mcp-env"
        columns={columns}
        rows={env}
        onChange={(rows) => dispatch(updateMcpConfig({ itemUid: item.uid, collectionUid: collection.uid, patch: { env: rows } }))}
        defaultRow={{ name: '', value: '' }}
        isDraft={Boolean(item.draft)}
      />
    </StyledWrapper>
  );
};

export default McpEnvironment;
