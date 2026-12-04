import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import McpArgumentForm from 'components/RequestPane/McpArgumentForm';
import McpCallTitleModal from 'components/RequestPane/McpCallTitleModal';
import { updateRequestBody } from 'providers/ReduxStore/slices/collections';
import {
  mcpTargetSelected,
  mcpDraftChanged,
  mcpResponseMoved,
  sendMcpCall,
  cancelMcpCall
} from 'providers/ReduxStore/slices/mcp';
import { addCall, getMcpTarget, getSavedCalls, setCallArguments } from 'utils/mcp/calls';
import Button from 'ui/Button';
import StyledWrapper from './StyledWrapper';

const McpCallEditor = ({ item, collection }) => {
  const dispatch = useDispatch();
  const connection = useSelector((state) => state.mcp[item.uid]);
  const [isNaming, setIsNaming] = useState(false);
  const target = getMcpTarget(item, connection);

  if (!target) {
    return (
      <StyledWrapper>
        <p className="muted">Pick a tool to build a call</p>
      </StyledWrapper>
    );
  }

  const { key, tool, saved, call } = target;
  const itemUid = item.uid;
  const isConnected = connection?.status === 'connected';
  const isRunning = Boolean(connection?.responses?.[key]?.running);

  const updateCalls = (content) =>
    dispatch(updateRequestBody({ itemUid, collectionUid: collection.uid, content }));

  const changeArguments = (text) => {
    if (saved) {
      updateCalls(setCallArguments(getSavedCalls(item), saved.uid, text));
    } else {
      dispatch(mcpDraftChanged({ itemUid, key, text }));
    }
  };

  const send = () => dispatch(isRunning ? cancelMcpCall(itemUid, key) : sendMcpCall(item, collection.uid));

  const saveAs = (title) => {
    const { calls, uid } = addCall(getSavedCalls(item), { title, name: call.name, arguments: call.arguments });
    updateCalls(calls);
    dispatch(mcpResponseMoved({ itemUid, from: key, to: `call:${uid}` }));
    dispatch(mcpTargetSelected({ itemUid, target: { callUid: uid } }));
    setIsNaming(false);
  };

  return (
    <StyledWrapper>
      <header>
        <div className="heading">
          <h3>{saved ? saved.title : call.name}</h3>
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
      {tool?.description && <p className="muted description">{tool.description}</p>}

      <McpArgumentForm
        key={key}
        schema={tool?.inputSchema}
        value={call.arguments}
        onChange={changeArguments}
        collection={collection}
        item={item}
      />

      {isNaming && <McpCallTitleModal title="Save call" onConfirm={saveAs} onClose={() => setIsNaming(false)} />}
    </StyledWrapper>
  );
};

export default McpCallEditor;
