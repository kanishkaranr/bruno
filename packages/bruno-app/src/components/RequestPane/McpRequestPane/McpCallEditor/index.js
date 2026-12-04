import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import McpArgumentForm from 'components/RequestPane/McpArgumentForm';
import McpCallTitleModal from 'components/RequestPane/McpCallTitleModal';
import SingleLineEditor from 'components/SingleLineEditor';
import { updateRequestBody } from 'providers/ReduxStore/slices/collections';
import {
  mcpTargetSelected,
  mcpDraftChanged,
  mcpResponseMoved,
  sendMcpCall,
  cancelMcpCall
} from 'providers/ReduxStore/slices/mcp';
import { useTheme } from 'providers/Theme';
import { addCall, getMcpTarget, getSavedCalls, setCallArguments, setCallUri } from 'utils/mcp/calls';
import { modelFromPromptArguments } from 'utils/mcp/schema-form';
import Button from 'ui/Button';
import StyledWrapper from './StyledWrapper';

const McpCallEditor = ({ item, collection }) => {
  const dispatch = useDispatch();
  const { displayedTheme } = useTheme();
  const connection = useSelector((state) => state.mcp[item.uid]);
  const [isNaming, setIsNaming] = useState(false);
  const target = getMcpTarget(item, connection);

  if (!target) {
    return (
      <StyledWrapper>
        <p className="muted">Pick something on the left to build a call</p>
      </StyledWrapper>
    );
  }

  const { key, tool, prompt, resource, template, saved, call } = target;
  const itemUid = item.uid;
  const isConnected = connection?.status === 'connected';
  const isRunning = Boolean(connection?.responses?.[key]?.running);

  const updateCalls = (content) =>
    dispatch(updateRequestBody({ itemUid, collectionUid: collection.uid, content }));

  const changeDraft = (text) => dispatch(mcpDraftChanged({ itemUid, key, text }));

  const changeArguments = (text) =>
    saved ? updateCalls(setCallArguments(getSavedCalls(item), saved.uid, text)) : changeDraft(text);

  const changeUri = (uri) =>
    saved ? updateCalls(setCallUri(getSavedCalls(item), saved.uid, uri)) : changeDraft(uri);

  const send = () => dispatch(isRunning ? cancelMcpCall(itemUid, key) : sendMcpCall(item, collection.uid));

  const saveAs = (title) => {
    const { type, name, uri, arguments: args } = call;
    const { calls, uid } = addCall(getSavedCalls(item), { title, type, name, uri, arguments: args });
    updateCalls(calls);
    dispatch(mcpResponseMoved({ itemUid, from: key, to: `call:${uid}` }));
    dispatch(mcpTargetSelected({ itemUid, target: { callUid: uid } }));
    setIsNaming(false);
  };

  const heading = saved?.title || call.name || resource?.name || template?.uriTemplate || call.uri;
  const description = (tool || prompt || resource || target)?.description;

  const renderInputs = () => {
    if (template) {
      return (
        <>
          <McpArgumentForm
            key={key}
            model={modelFromPromptArguments(template.names.map((name) => ({ name })))}
            value={target.values}
            onChange={changeDraft}
            collection={collection}
            item={item}
          />
          <p className="muted expanded">
            Sends <code data-testid="mcp-expanded-uri">{call.uri}</code>
          </p>
        </>
      );
    }

    if (call.type === 'resource') {
      return (
        <div className="uri" data-testid="mcp-uri">
          <SingleLineEditor
            key={key}
            value={call.uri || ''}
            onChange={changeUri}
            onRun={() => dispatch(sendMcpCall(item, collection.uid))}
            theme={displayedTheme}
            collection={collection}
            item={item}
          />
        </div>
      );
    }

    return (
      <McpArgumentForm
        key={key}
        schema={tool?.inputSchema}
        model={prompt && modelFromPromptArguments(prompt.arguments)}
        value={call.arguments}
        onChange={changeArguments}
        collection={collection}
        item={item}
      />
    );
  };

  return (
    <StyledWrapper>
      <header>
        <div className="heading">
          <h3>{heading}</h3>
          {saved && <span className="muted">{call.name}</span>}
        </div>
        {!saved && (
          <Button size="sm" color="secondary" variant="outline" data-testid="mcp-save-call" onClick={() => setIsNaming(true)}>
            Save call
          </Button>
        )}
        <Button size="sm" color="primary" data-testid="mcp-send" disabled={!isConnected && !isRunning} onClick={send}>
          {isRunning ? 'Cancel' : 'Send'}
        </Button>
      </header>
      {description && <p className="muted description">{description}</p>}

      {renderInputs()}

      {isNaming && <McpCallTitleModal title="Save call" onConfirm={saveAs} onClose={() => setIsNaming(false)} />}
    </StyledWrapper>
  );
};

export default McpCallEditor;
