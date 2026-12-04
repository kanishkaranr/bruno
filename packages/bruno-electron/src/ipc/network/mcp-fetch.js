const { getHttpHttpsAgents } = require('@usebruno/requests');
const { buildCertsAndProxyConfig } = require('./cert-utils');
const { preferencesUtil } = require('../../store/preferences');
const { requestWithAgent } = require('../../utils/fetch-with-proxy-and-ca');

// Global fetch ignores Node agents, so it is only used when there is nothing for an agent to do.
const needsAgent = (agent, isHttps, clientCertificates) => {
  if (agent?.proxy) return true;
  if (!isHttps) return false;

  return clientCertificates.certs.length > 0
    || !preferencesUtil.shouldVerifyTls()
    || preferencesUtil.shouldUseCustomCaCertificate();
};

/** A `fetch` that follows the app's proxy, certificate and TLS settings for a collection. */
const createMcpFetch = ({ collection, request, envVars, runtimeVariables, processEnvVars }) => async (input, init = {}) => {
  const url = new URL(input);
  const isHttps = url.protocol === 'https:';
  const config = await buildCertsAndProxyConfig({
    collectionUid: collection.uid,
    collection,
    collectionPath: collection.pathname,
    envVars,
    runtimeVariables,
    processEnvVars,
    request
  });

  const { httpAgent, httpsAgent } = await getHttpHttpsAgents({
    ...config,
    requestUrl: url.href,
    // The agent is destroyed with its response, so it must not be one shared with other requests.
    options: { ...config.options, cacheSslSession: false }
  });
  const agent = isHttps ? httpsAgent : httpAgent;

  return needsAgent(agent, isHttps, config.clientCertificates) ? requestWithAgent(url, init, agent) : fetch(input, init);
};

module.exports = { createMcpFetch };
