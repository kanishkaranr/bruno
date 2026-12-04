import React from 'react';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from 'providers/Theme';
import McpRequestPane from './index';

jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: (selector) => selector({ tabs: { tabs: [] }, app: { preferences: {} } })
}));

jest.mock('ui/ResponsiveTabs', () => ({ tabs }) => <div data-testid="tabs">{tabs.map((tab) => tab.label).join(',')}</div>);
jest.mock('./McpCalls', () => () => null);
jest.mock('./McpAuth', () => () => null);
jest.mock('./McpSettings', () => () => null);
jest.mock('components/Documentation', () => () => null);
jest.mock('components/Documentation/DocsAction', () => () => null);
jest.mock('components/RequestPane/RequestHeaders', () => () => null);
jest.mock('components/RequestPane/Vars/VarsTable', () => () => null);
jest.mock('components/RequestPane/McpStdioSettings/McpArguments', () => () => null);
jest.mock('components/RequestPane/McpStdioSettings/McpEnvironment', () => () => null);
jest.mock('components/RequestPane/McpStdioSettings/McpWorkingDirectory', () => () => null);
jest.mock('providers/ReduxStore/slices/tabs', () => ({ updateRequestPaneTab: jest.fn() }));
jest.mock('utils/auth', () => ({ hasEffectiveAuth: () => false }));

const tabsFor = (transport) => {
  render(
    <ThemeProvider>
      <McpRequestPane item={{ uid: 'item1', request: { transport } }} collection={{ uid: 'col1' }} />
    </ThemeProvider>
  );
  return screen.getByTestId('tabs').textContent;
};

describe('McpRequestPane', () => {
  it('offers headers and auth for an HTTP server', () => {
    expect(tabsFor('http')).toBe('Calls,Headers,Auth,Vars,Settings,Docs');
  });

  it('offers arguments, environment and working directory in their place for stdio', () => {
    expect(tabsFor('stdio')).toBe('Calls,Arguments,Environment,Working directory,Vars,Settings,Docs');
  });
});
