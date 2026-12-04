import React, { useMemo } from 'react';
import get from 'lodash/get';
import AuthFields from 'components/RequestPane/Auth/AuthFields';
import InheritedAuth, { InheritedAuthSourceLabel } from 'components/RequestPane/Auth/InheritedAuth';
import WSAuthMode from 'components/RequestPane/WSRequestPane/WSAuth/WSAuthMode';
import { updateAuth } from 'providers/ReduxStore/slices/collections';
import { getEffectiveAuthSource } from 'utils/auth';
import { humanizeRequestAuthMode } from 'utils/collections';
import { AUTH_MODES_WS } from 'utils/common/constants';

// MCP takes the same modes as WebSocket, so its mode picker serves both.
const McpAuth = ({ item, collection }) => {
  const request = get(item.draft || item, 'request', {});
  const authMode = request.auth?.mode;
  const inheritedSource = useMemo(
    () => (authMode === 'inherit' ? getEffectiveAuthSource(collection, item) : null),
    [authMode, item, collection]
  );

  const renderFields = () => {
    if (authMode === 'inherit') {
      return (
        <InheritedAuth collection={collection} item={item} inheritedSource={inheritedSource} supportedModes={AUTH_MODES_WS} />
      );
    }
    if (!AUTH_MODES_WS.includes(authMode)) {
      return <p>{humanizeRequestAuthMode(authMode)} is not supported for MCP</p>;
    }
    return (
      <AuthFields authMode={authMode} collection={collection} item={item} request={request} updateAuth={updateAuth} />
    );
  };

  return (
    <div className="w-full overflow-auto">
      <div className="flex flex-col items-start gap-2 mb-4 min-w-0">
        <WSAuthMode item={item} collection={collection} />
        {authMode === 'inherit' && inheritedSource ? (
          <InheritedAuthSourceLabel
            collection={collection}
            inheritedSource={inheritedSource}
            supportedModes={AUTH_MODES_WS}
            unsupportedMessage={`${humanizeRequestAuthMode(inheritedSource.auth?.mode)} is not supported for MCP`}
          />
        ) : null}
      </div>
      {renderFields()}
    </div>
  );
};

export default McpAuth;
