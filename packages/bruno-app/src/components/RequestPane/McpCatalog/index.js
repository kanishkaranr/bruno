import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { IconEdit, IconRefresh, IconTrash } from '@tabler/icons';
import McpCallTitleModal from 'components/RequestPane/McpCallTitleModal';
import { updateRequestBody } from 'providers/ReduxStore/slices/collections';
import { mcpTargetSelected, refreshMcpLists } from 'providers/ReduxStore/slices/mcp';
import { getMcpTarget, getSavedCalls, renameCall, selectCall } from 'utils/mcp/calls';
import StyledWrapper from './StyledWrapper';

// One entry per tool the server offers or a call was saved for, filtered by `term`.
const groupByTool = (tools, calls, term) => {
  const groups = new Map();
  tools.forEach(({ name, description }) => groups.set(name, { name, description, calls: [] }));
  calls.forEach((call) => {
    if (!groups.has(call.name)) groups.set(call.name, { name: call.name, calls: [] });
    groups.get(call.name).calls.push(call);
  });

  const needle = term.trim().toLowerCase();
  const matches = (text) => Boolean(text?.toLowerCase().includes(needle));

  return [...groups.values()].flatMap((group) => {
    if (!needle || matches(group.name) || matches(group.description)) return [group];
    const found = group.calls.filter((call) => matches(call.title));
    return found.length ? [{ ...group, calls: found }] : [];
  });
};

const McpCatalog = ({ item, collection }) => {
  const dispatch = useDispatch();
  const connection = useSelector((state) => state.mcp[item.uid]);
  const [search, setSearch] = useState('');
  const [renaming, setRenaming] = useState(null);

  const { status, lists } = connection || {};
  const allCalls = getSavedCalls(item);
  const calls = allCalls.filter((call) => call.type === 'tool');
  const targetKey = getMcpTarget(item, connection)?.key;
  const groups = groupByTool(lists?.tools || [], calls, search);

  const updateCalls = (content) =>
    dispatch(updateRequestBody({ itemUid: item.uid, collectionUid: collection.uid, content }));
  const pick = (target) => dispatch(mcpTargetSelected({ itemUid: item.uid, target }));

  const openCall = (call) => {
    pick({ callUid: call.uid });
    if (!call.selected) updateCalls(selectCall(allCalls, call.uid));
  };

  // Takes the call as an argument: React Compiler reads what a closure dereferences during render,
  // and nothing is being renamed on most renders.
  const rename = (call, title) => {
    updateCalls(renameCall(allCalls, call.uid, title));
    setRenaming(null);
  };

  return (
    <StyledWrapper>
      <input
        type="text"
        className="search mousetrap"
        data-testid="mcp-search"
        placeholder="Search tools"
        autoComplete="off"
        spellCheck={false}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />

      {lists?.errors?.map((error) => (
        <p key={error.kind} className="error" data-testid="mcp-list-error">
          Could not list {error.kind}: {error.message}
        </p>
      ))}
      {status === 'connected' && lists?.stale && (
        <button type="button" className="refresh" data-testid="mcp-refresh" onClick={() => dispatch(refreshMcpLists(item.uid))}>
          <IconRefresh size={14} strokeWidth={1.5} /> The server's lists changed. Refresh
        </button>
      )}

      {lists?.tools && <h3>Tools ({lists.tools.length})</h3>}
      {!lists && !calls.length && <p className="muted">Connect to see the tools</p>}

      <ul>
        {groups.map((group) => (
          <li key={group.name}>
            <button
              type="button"
              className={`entry ${targetKey === `tool:${group.name}` ? 'active' : ''}`}
              data-testid={`mcp-tool-${group.name}`}
              onClick={() => pick({ toolName: group.name })}
            >
              <span className="name">{group.name}</span>
              {group.description && (
                <span className="description" title={group.description}>
                  {group.description}
                </span>
              )}
            </button>
            {group.calls.map((call) => (
              <div key={call.uid} className={`saved ${targetKey === `call:${call.uid}` ? 'active' : ''}`}>
                <button type="button" className="title" data-testid="mcp-saved-call" onClick={() => openCall(call)}>
                  {call.title}
                </button>
                <button
                  type="button"
                  className="action"
                  aria-label={`Rename ${call.title}`}
                  data-testid="mcp-call-rename"
                  onClick={() => setRenaming(call)}
                >
                  <IconEdit size={14} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="action"
                  aria-label={`Delete ${call.title}`}
                  data-testid="mcp-call-delete"
                  onClick={() => updateCalls(allCalls.filter(({ uid }) => uid !== call.uid))}
                >
                  <IconTrash size={14} strokeWidth={1.5} />
                </button>
              </div>
            ))}
          </li>
        ))}
      </ul>

      {renaming && (
        <McpCallTitleModal
          title="Rename call"
          initialValue={renaming.title}
          onConfirm={(title) => rename(renaming, title)}
          onClose={() => setRenaming(null)}
        />
      )}
    </StyledWrapper>
  );
};

export default McpCatalog;
