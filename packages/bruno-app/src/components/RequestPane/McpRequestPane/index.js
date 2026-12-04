import React, { useRef } from 'react';
import find from 'lodash/find';
import get from 'lodash/get';
import { useDispatch, useSelector } from 'react-redux';
import Documentation from 'components/Documentation';
import DocsAction from 'components/Documentation/DocsAction';
import RequestHeaders from 'components/RequestPane/RequestHeaders';
import McpArguments from 'components/RequestPane/McpStdioSettings/McpArguments';
import McpEnvironment from 'components/RequestPane/McpStdioSettings/McpEnvironment';
import McpWorkingDirectory from 'components/RequestPane/McpStdioSettings/McpWorkingDirectory';
import VarsTable from 'components/RequestPane/Vars/VarsTable';
import StatusDot from 'components/StatusDot';
import { updateRequestPaneTab } from 'providers/ReduxStore/slices/tabs';
import HeightBoundContainer from 'ui/HeightBoundContainer';
import ResponsiveTabs from 'ui/ResponsiveTabs';
import { hasEffectiveAuth } from 'utils/auth';
import { AUTH_MODES_WS } from 'utils/common/constants';
import McpAuth from './McpAuth';
import McpCalls from './McpCalls';
import McpSettings from './McpSettings';
import StyledWrapper from './StyledWrapper';

const count = (entries) => {
  const enabled = entries.filter((entry) => entry.enabled).length;
  return enabled > 0 ? <sup className="ml-[.125rem] font-medium">{enabled}</sup> : null;
};

const McpRequestPane = ({ item, collection }) => {
  const dispatch = useDispatch();
  const requestPaneTab = useSelector((state) => find(state.tabs.tabs, { uid: item.uid })?.requestPaneTab);
  const rightContentRef = useRef(null);

  const request = get(item.draft || item, 'request', {});
  const requestVars = get(request, 'vars.req', []);

  // A program takes arguments and an environment where a server takes headers and auth.
  const connectionTabs = request.transport === 'stdio'
    ? [
        { key: 'args', label: 'Arguments', indicator: request.args?.length ? <sup className="ml-[.125rem] font-medium">{request.args.length}</sup> : null },
        { key: 'env', label: 'Environment', indicator: count(request.env || []) },
        { key: 'cwd', label: 'Working directory', indicator: request.cwd ? <StatusDot type="default" /> : null }
      ]
    : [
        { key: 'headers', label: 'Headers', indicator: count(request.headers || []) },
        {
          key: 'auth',
          label: 'Auth',
          indicator: hasEffectiveAuth(collection, item, AUTH_MODES_WS) ? <StatusDot type="default" dataTestId="auth" /> : null
        }
      ];

  const tabs = [
    { key: 'body', label: 'Calls' },
    ...connectionTabs,
    { key: 'vars', label: 'Vars', indicator: count(requestVars) },
    { key: 'settings', label: 'Settings' },
    { key: 'docs', label: 'Docs', indicator: request.docs ? <StatusDot type="default" /> : null }
  ];

  const panels = {
    body: () => <McpCalls item={item} collection={collection} />,
    headers: () => <RequestHeaders item={item} collection={collection} />,
    auth: () => <McpAuth item={item} collection={collection} />,
    args: () => <McpArguments item={item} collection={collection} />,
    env: () => <McpEnvironment item={item} collection={collection} />,
    cwd: () => <McpWorkingDirectory item={item} collection={collection} />,
    // MCP has no response variables, only the ones set before a request.
    vars: () => (
      <VarsTable item={item} collection={collection} vars={requestVars} varType="request" isDraft={Boolean(item.draft)} />
    ),
    settings: () => <McpSettings item={item} collection={collection} />,
    docs: () => <Documentation item={item} collection={collection} />
  };
  const activeTab = tabs.some((tab) => tab.key === requestPaneTab) ? requestPaneTab : 'body';

  const rightContent = activeTab === 'docs' ? (
    <div ref={rightContentRef}>
      <DocsAction />
    </div>
  ) : null;

  return (
    <StyledWrapper className="flex flex-col h-full relative">
      <ResponsiveTabs
        tabs={tabs}
        activeTab={activeTab}
        onTabSelect={(tab) => dispatch(updateRequestPaneTab({ uid: item.uid, requestPaneTab: tab }))}
        rightContent={rightContent}
        rightContentRef={rightContent ? rightContentRef : null}
      />
      <section className="flex w-full flex-1 min-h-0 mt-4">
        <HeightBoundContainer>{panels[activeTab]()}</HeightBoundContainer>
      </section>
    </StyledWrapper>
  );
};

export default McpRequestPane;
