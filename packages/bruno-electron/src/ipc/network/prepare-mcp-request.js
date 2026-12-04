const path = require('node:path');
const { cloneDeep, get, mapValues } = require('lodash');
const interpolateVars = require('./interpolate-vars');
const { interpolateString } = require('./interpolate-string');
const { applyConnectionAuth } = require('./apply-connection-auth');
const { createMcpFetch } = require('./mcp-fetch');
const resolveCommand = require('./resolve-command');
const { getProcessEnvVars } = require('../../store/process-env');
const { waitForShellEnv } = require('../../store/shell-env-state');
const {
  getEnvVars,
  getTreePathFromCollectionToItem,
  mergeHeaders,
  mergeVars,
  mergeAuth,
  getFormattedCollectionOauth2Credentials
} = require('../../utils/collection');

const DEFAULT_TIMEOUT = 30000;
const UNSUPPORTED_AUTH_MODES = ['awsv4', 'digest', 'ntlm', 'wsse', 'oauth1', 'akamai-edgegrid'];
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const SECRET_NAME = /key|token|secret|password/i;
const MASK = '••••••';

const getMcpTimeout = (item) => {
  const timeout = Number(get(item.draft || item, 'settings.timeout'));
  return timeout > 0 ? timeout : DEFAULT_TIMEOUT;
};

const interpolatorFor = (variables, collection) => (text) => interpolateString(text, {
  ...variables,
  runtimeVariables: { ...variables.oauth2CredentialVariables, ...variables.runtimeVariables },
  promptVariables: collection.promptVariables
});

// The item's request with collection and folder settings applied, and every variable it can use.
const resolveRequest = (item, collection, environment, runtimeVariables) => {
  const itemCopy = cloneDeep(item);
  const request = itemCopy.draft ? itemCopy.draft.request : itemCopy.request;
  request.auth = request.auth || { mode: 'none' };

  const requestTreePath = getTreePathFromCollectionToItem(collection, itemCopy);
  if (requestTreePath?.length) {
    mergeHeaders(collection, request, requestTreePath);
    mergeVars(collection, request, requestTreePath);
    mergeAuth(collection, request, requestTreePath);
  }

  const variables = {
    envVars: getEnvVars(environment),
    runtimeVariables,
    processEnvVars: getProcessEnvVars(collection.uid),
    collectionVariables: request.collectionVariables,
    folderVariables: request.folderVariables,
    requestVariables: request.requestVariables,
    globalEnvironmentVariables: collection.globalEnvironmentVariables,
    globalEnvironmentName: collection.globalEnvironmentName,
    oauth2CredentialVariables: getFormattedCollectionOauth2Credentials({
      oauth2Credentials: collection.oauth2Credentials
    })
  };

  return { request, variables, interpolate: interpolatorFor(variables, collection) };
};

const createMcpInterpolator = (item, collection, environment, runtimeVariables) =>
  resolveRequest(item, collection, environment, runtimeVariables).interpolate;

const assertAuthIsSupported = ({ mode, oauth2 }) => {
  if (UNSUPPORTED_AUTH_MODES.includes(mode)) {
    throw new Error(`${mode} auth is not supported for MCP`);
  }
  if (mode === 'oauth2' && oauth2?.grantType === 'implicit') {
    throw new Error('oauth2 implicit grant is not supported for MCP');
  }
};

// The same variables with the user's stored secrets hidden. Values a server chooses, such as OAuth 2.0
// tokens, stay visible: a hidden one could change what the program does.
const maskSecrets = (variables, environment, collection) => {
  const declared = [...(environment?.inheritedVariables || []), ...(environment?.variables || [])];
  const secretNames = new Set(declared.filter((variable) => variable.enabled && variable.secret).map((variable) => variable.name));
  const globalSecretNames = new Set(collection.globalEnvSecrets || []);
  const mask = (values, isSecret) => mapValues(values, (value, name) => (isSecret(name) ? MASK : value));

  return {
    ...variables,
    envVars: mask(variables.envVars, (name) => secretNames.has(name)),
    globalEnvironmentVariables: mask(variables.globalEnvironmentVariables, (name) => globalSecretNames.has(name))
  };
};

const fillStdioConfig = (request, collection, interpolate) => ({
  command: interpolate(request.command)?.trim() || '',
  args: (request.args || []).map((arg) => interpolate(arg)),
  cwd: path.resolve(collection.pathname, interpolate(request.cwd)?.trim() || ''),
  env: Object.fromEntries(
    (request.env || []).filter((entry) => entry.enabled && entry.name).map((entry) => [entry.name, interpolate(entry.value) || ''])
  )
});

// cmd.exe looks in the working directory first for the programs a server starts, unless told not to.
const withoutCwdLookup = (env) =>
  (process.platform === 'win32' ? { NoDefaultCurrentDirectoryInExePath: '1', ...env } : env);

// The program, arguments and directory are shown exactly as they run; only environment values are hidden.
const prepareStdioRequest = (item, { request, variables, interpolate }, environment, collection) => {
  const filled = fillStdioConfig(request, collection, interpolate);
  if (!filled.command) throw new Error('Enter a command');
  const config = { ...filled, command: resolveCommand(filled.command, { cwd: filled.cwd, env: filled.env }) };

  const shown = fillStdioConfig(request, collection, interpolatorFor(maskSecrets(variables, environment, collection), collection));

  return {
    itemUid: item.uid,
    timeout: getMcpTimeout(item),
    config: { transport: 'stdio', ...config, env: withoutCwdLookup(config.env) },
    approval: { ...config, env: mapValues(shown.env, (value, name) => (SECRET_NAME.test(name) ? MASK : value)) }
  };
};

/** What McpClient needs to connect to the server an item describes. */
const prepareMcpRequest = async (item, collection, environment, runtimeVariables) => {
  const isStdio = (item.draft || item).request.transport === 'stdio';
  // The command is found on the PATH of the user's shell, which Bruno loads in the background.
  if (isStdio) await waitForShellEnv();

  const resolved = resolveRequest(item, collection, environment, runtimeVariables);
  if (isStdio) return prepareStdioRequest(item, resolved, environment, collection);

  const { request, variables, interpolate } = resolved;

  const address = interpolate(request.url)?.trim();
  if (!address) throw new Error('Enter a server URL');
  request.url = HAS_SCHEME.test(address) ? address : `http://${address}`;

  assertAuthIsSupported(request.auth);
  // The query is built before the rest of the request is filled, so the API key is filled first.
  if (request.auth.mode === 'apikey' && request.auth.apikey?.placement === 'queryparams') {
    const { key, value } = request.auth.apikey;
    request.auth = { ...request.auth, apikey: { ...request.auth.apikey, key: interpolate(key), value: interpolate(value) } };
  }

  const headers = Object.fromEntries(
    (request.headers || []).filter((header) => header.enabled && header.name).map((header) => [header.name, header.value || ''])
  );
  const prepared = { uid: item.uid, mode: 'mcp', url: request.url, headers, vars: request.vars, ...variables };
  const addressBeforeAuth = request.url;

  await applyConnectionAuth(prepared, request, collection);
  if (request.url !== addressBeforeAuth) prepared.url = request.url;

  const { envVars, processEnvVars } = variables;
  interpolateVars(prepared, envVars, runtimeVariables, processEnvVars, collection.promptVariables);

  return {
    itemUid: item.uid,
    timeout: getMcpTimeout(item),
    oauth2Credentials: prepared.oauth2Credentials,
    config: {
      transport: 'http',
      url: prepared.url,
      headers: prepared.headers,
      fetch: createMcpFetch({ collection, request, envVars, runtimeVariables, processEnvVars })
    }
  };
};

module.exports = { prepareMcpRequest, createMcpInterpolator, getMcpTimeout };
