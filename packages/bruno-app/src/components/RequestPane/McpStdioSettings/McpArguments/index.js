import React from 'react';
import get from 'lodash/get';
import { useDispatch } from 'react-redux';
import { IconPlus, IconTrash } from '@tabler/icons';
import SingleLineEditor from 'components/SingleLineEditor/index';
import { updateMcpConfig } from 'providers/ReduxStore/slices/collections';
import { saveRequest, sendRequest } from 'providers/ReduxStore/slices/collections/actions';
import { useTheme } from 'providers/Theme';
import ActionIcon from 'ui/ActionIcon';
import Button from 'ui/Button';
import StyledWrapper from '../StyledWrapper';

const McpArguments = ({ item, collection }) => {
  const dispatch = useDispatch();
  const { displayedTheme } = useTheme();
  const args = get(item.draft || item, 'request.args', []);

  const update = (next) => dispatch(updateMcpConfig({ itemUid: item.uid, collectionUid: collection.uid, patch: { args: next } }));

  return (
    <StyledWrapper className="w-full">
      <p className="muted mb-2">Each row is passed to the command as one argument, without a shell.</p>
      {args.map((arg, index) => (
        <div key={index} className="flex items-center gap-2 mb-2">
          <div className="field flex-1 min-w-0 px-2 py-1" data-testid="mcp-arg">
            <SingleLineEditor
              value={arg}
              onChange={(value) => update(args.map((current, i) => (i === index ? value : current)))}
              onSave={() => dispatch(saveRequest(item.uid, collection.uid))}
              onRun={() => dispatch(sendRequest(item, collection.uid))}
              theme={displayedTheme}
              collection={collection}
              item={item}
            />
          </div>
          <ActionIcon
            label="Remove argument"
            data-testid="mcp-arg-remove"
            onClick={() => update(args.filter((_, i) => i !== index))}
          >
            <IconTrash size={16} strokeWidth={1.5} />
          </ActionIcon>
        </div>
      ))}
      <Button
        size="sm"
        variant="ghost"
        color="secondary"
        icon={<IconPlus size={14} strokeWidth={1.5} />}
        data-testid="mcp-arg-add"
        onClick={() => update([...args, ''])}
      >
        Add argument
      </Button>
    </StyledWrapper>
  );
};

export default McpArguments;
