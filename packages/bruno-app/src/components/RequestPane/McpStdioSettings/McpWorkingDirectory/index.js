import React from 'react';
import get from 'lodash/get';
import { useDispatch } from 'react-redux';
import SingleLineEditor from 'components/SingleLineEditor/index';
import { updateMcpConfig } from 'providers/ReduxStore/slices/collections';
import { browseDirectory, saveRequest, sendRequest } from 'providers/ReduxStore/slices/collections/actions';
import { useTheme } from 'providers/Theme';
import Button from 'ui/Button';
import { getRelativePathWithinBasePath, normalizePath } from 'utils/common/path';
import StyledWrapper from '../StyledWrapper';

const McpWorkingDirectory = ({ item, collection }) => {
  const dispatch = useDispatch();
  const { displayedTheme } = useTheme();
  const cwd = get(item.draft || item, 'request.cwd', '');

  const update = (value) => dispatch(updateMcpConfig({ itemUid: item.uid, collectionUid: collection.uid, patch: { cwd: value } }));

  const browse = async () => {
    const chosen = await dispatch(browseDirectory());
    if (!chosen) return;
    // A folder inside the collection is stored relative to it, so that the file works on other machines.
    const isRoot = normalizePath(chosen) === normalizePath(collection.pathname);
    update(isRoot ? '' : getRelativePathWithinBasePath(collection.pathname, chosen, true));
  };

  return (
    <StyledWrapper className="w-full">
      <p className="muted mb-2">Where the command runs. Empty means the collection folder; a relative path starts there.</p>
      <div className="flex items-center gap-2">
        <div className="field flex-1 min-w-0 px-2 py-1" data-testid="mcp-cwd">
          <SingleLineEditor
            value={cwd}
            onChange={update}
            onSave={() => dispatch(saveRequest(item.uid, collection.uid))}
            onRun={() => dispatch(sendRequest(item, collection.uid))}
            placeholder="Collection folder"
            theme={displayedTheme}
            collection={collection}
            item={item}
          />
        </div>
        <Button size="sm" color="secondary" variant="outline" data-testid="mcp-cwd-browse" onClick={browse}>
          Browse
        </Button>
      </div>
    </StyledWrapper>
  );
};

export default McpWorkingDirectory;
