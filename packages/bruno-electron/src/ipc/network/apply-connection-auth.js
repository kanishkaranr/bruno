const { cloneDeep } = require('lodash');
const interpolateVars = require('./interpolate-vars');
const { interpolateString } = require('./interpolate-string');
const { getCertsAndProxyConfig } = require('./cert-utils');
const { setAuthHeaders } = require('./prepare-request');
const {
  getOAuth2TokenUsingPasswordCredentials,
  getOAuth2TokenUsingClientCredentials,
  getOAuth2TokenUsingAuthorizationCode
} = require('../../utils/oauth2');

/**
 * Applies a request's authentication to a long-lived connection (WebSocket, MCP).
 * Writes headers and URL changes onto `prepared`, which also carries the variables used to fill them.
 * An OAuth 2.0 token placed in the query is written to `request.url`.
 */
const applyConnectionAuth = async (prepared, request, collection, certsAndProxyConfig = {}) => {
  const { envVars, runtimeVariables, processEnvVars } = prepared;
  const { promptVariables = {} } = collection;

  setAuthHeaders(prepared, request, collection);

  if (prepared.oauth2) {
    const requestCopy = cloneDeep(prepared);
    const { oauth2: { grantType, tokenPlacement, tokenHeaderPrefix, tokenQueryKey, accessTokenUrl, refreshTokenUrl } = {}, collectionVariables, folderVariables, requestVariables } = requestCopy || {};

    // Get cert/proxy configs for token and refresh URLs
    let certsAndProxyConfigForTokenUrl = certsAndProxyConfig;
    let certsAndProxyConfigForRefreshUrl = certsAndProxyConfig;

    if (accessTokenUrl && grantType !== 'implicit') {
      const interpolatedTokenUrl = interpolateString(accessTokenUrl, {
        globalEnvironmentVariables: request.globalEnvironmentVariables,
        collectionVariables,
        envVars,
        folderVariables,
        requestVariables,
        runtimeVariables,
        processEnvVars,
        promptVariables
      });
      const tokenRequestForConfig = { ...requestCopy, url: interpolatedTokenUrl };
      certsAndProxyConfigForTokenUrl = await getCertsAndProxyConfig({
        collectionUid: collection.uid,
        collection,
        request: tokenRequestForConfig,
        envVars,
        runtimeVariables,
        processEnvVars,
        collectionPath: collection.pathname,
        globalEnvironmentVariables: request.globalEnvironmentVariables
      });
    }

    const tokenUrlForRefresh = refreshTokenUrl || accessTokenUrl;
    if (tokenUrlForRefresh && grantType !== 'implicit') {
      const interpolatedRefreshUrl = interpolateString(tokenUrlForRefresh, {
        globalEnvironmentVariables: request.globalEnvironmentVariables,
        collectionVariables,
        envVars,
        folderVariables,
        requestVariables,
        runtimeVariables,
        processEnvVars,
        promptVariables
      });
      const refreshRequestForConfig = { ...requestCopy, url: interpolatedRefreshUrl };
      certsAndProxyConfigForRefreshUrl = await getCertsAndProxyConfig({
        collectionUid: collection.uid,
        collection,
        request: refreshRequestForConfig,
        envVars,
        runtimeVariables,
        processEnvVars,
        collectionPath: collection.pathname,
        globalEnvironmentVariables: request.globalEnvironmentVariables
      });
    }

    let credentials, credentialsId, oauth2Url, debugInfo;

    switch (grantType) {
      case 'authorization_code':
        interpolateVars(requestCopy, envVars, runtimeVariables, processEnvVars);
        ({
          credentials,
          url: oauth2Url,
          credentialsId,
          debugInfo
        } = await getOAuth2TokenUsingAuthorizationCode({
          request: requestCopy,
          collectionUid: collection.uid,
          certsAndProxyConfigForTokenUrl,
          certsAndProxyConfigForRefreshUrl
        }));
        prepared.oauth2Credentials = {
          credentials,
          url: oauth2Url,
          collectionUid: collection.uid,
          credentialsId,
          debugInfo,
          folderUid: request.oauth2Credentials?.folderUid
        };
        if (tokenPlacement === 'header') {
          prepared.headers['Authorization'] = `${tokenHeaderPrefix} ${credentials?.access_token}`;
        } else {
          try {
            const url = new URL(request.url);
            url?.searchParams?.set(tokenQueryKey, credentials?.access_token);
            request.url = url?.toString();
          } catch (error) {}
        }
        break;
      case 'client_credentials':
        interpolateVars(requestCopy, envVars, runtimeVariables, processEnvVars);
        ({
          credentials,
          url: oauth2Url,
          credentialsId,
          debugInfo
        } = await getOAuth2TokenUsingClientCredentials({
          request: requestCopy,
          collectionUid: collection.uid,
          certsAndProxyConfigForTokenUrl,
          certsAndProxyConfigForRefreshUrl
        }));
        prepared.oauth2Credentials = {
          credentials,
          url: oauth2Url,
          collectionUid: collection.uid,
          credentialsId,
          debugInfo,
          folderUid: request.oauth2Credentials?.folderUid
        };
        if (tokenPlacement === 'header') {
          prepared.headers['Authorization'] = `${tokenHeaderPrefix} ${credentials?.access_token}`;
        } else {
          try {
            const url = new URL(request.url);
            url?.searchParams?.set(tokenQueryKey, credentials?.access_token);
            request.url = url?.toString();
          } catch (error) {}
        }
        break;
      case 'password':
        interpolateVars(requestCopy, envVars, runtimeVariables, processEnvVars);
        ({
          credentials,
          url: oauth2Url,
          credentialsId,
          debugInfo
        } = await getOAuth2TokenUsingPasswordCredentials({
          request: requestCopy,
          collectionUid: collection.uid,
          certsAndProxyConfigForTokenUrl,
          certsAndProxyConfigForRefreshUrl
        }));
        prepared.oauth2Credentials = {
          credentials,
          url: oauth2Url,
          collectionUid: collection.uid,
          credentialsId,
          debugInfo,
          folderUid: request.oauth2Credentials?.folderUid
        };
        if (tokenPlacement === 'header') {
          prepared.headers['Authorization'] = `${tokenHeaderPrefix} ${credentials?.access_token}`;
        } else {
          try {
            const url = new URL(request.url);
            url?.searchParams?.set(tokenQueryKey, credentials?.access_token);
            request.url = url?.toString();
          } catch (error) {}
        }
        break;
    }
  }

  // Add API key to the URL if placement is queryparams
  if (prepared.apiKeyAuthValueForQueryParams && prepared.apiKeyAuthValueForQueryParams.placement === 'queryparams') {
    try {
      const urlObj = new URL(prepared.url);

      const globalEnvironmentVariables = request.globalEnvironmentVariables;
      const promptVariables = collection?.promptVariables || {};

      const interpolationOptions = {
        globalEnvironmentVariables,
        envVars,
        runtimeVariables,
        promptVariables,
        processEnvVars
      };

      const key = interpolateString(prepared.apiKeyAuthValueForQueryParams.key, interpolationOptions);
      const value = interpolateString(prepared.apiKeyAuthValueForQueryParams.value, interpolationOptions);

      urlObj.searchParams.set(key, value);
      prepared.url = urlObj.toString();
    } catch (error) {
      console.error('Error adding API key to the URL:', error);
    }
  }

  delete prepared.apiKeyAuthValueForQueryParams;
};

module.exports = { applyConnectionAuth };
