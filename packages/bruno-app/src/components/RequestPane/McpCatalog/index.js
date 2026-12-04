import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { IconEdit, IconRefresh, IconTrash } from '@tabler/icons';
import McpCallTitleModal from 'components/RequestPane/McpCallTitleModal';
import { updateRequestBody } from 'providers/ReduxStore/slices/collections';
import { mcpTargetSelected, refreshMcpLists } from 'providers/ReduxStore/slices/mcp';
import { getMcpTarget, getSavedCalls, renameCall, selectCall } from 'utils/mcp/calls';
import StyledWrapper from './StyledWrapper';

const entry = (kind, id, target, { name, description } = {}) => ({
  testId: `mcp-${kind}-${id}`,
  id,
  label: name || id,
  description,
  target,
  key: `${kind}:${id}`
});

// The three things a server offers. `idOf` says which entry a saved call belongs under.
const SECTIONS = [
  {
    type: 'tool',
    title: 'Tools',
    listed: ({ tools = [] }) => tools.map((tool) => entry('tool', tool.name, { toolName: tool.name }, tool)),
    idOf: (call) => call.name,
    unlisted: (id) => entry('tool', id, { toolName: id })
  },
  {
    type: 'resource',
    title: 'Resources',
    listed: ({ resources = [], resourceTemplates = [] }) => [
      ...resources.map((resource) => entry('resource', resource.uri, { resourceUri: resource.uri }, resource)),
      ...resourceTemplates.map((template) =>
        entry('template', template.uriTemplate, { templateUri: template.uriTemplate }, template)
      )
    ],
    idOf: (call) => call.uri,
    unlisted: (id) => entry('resource', id, { resourceUri: id })
  },
  {
    type: 'prompt',
    title: 'Prompts',
    listed: ({ prompts = [] }) => prompts.map((prompt) => entry('prompt', prompt.name, { promptName: prompt.name }, prompt)),
    idOf: (call) => call.name,
    unlisted: (id) => entry('prompt', id, { promptName: id })
  }
];

// One group per entry the server offers or a call was saved for.
const groupSection = ({ type, listed, idOf, unlisted }, lists, calls) => {
  const offered = lists ? listed(lists) : [];
  const groups = new Map(offered.map((offer) => [offer.testId, { ...offer, calls: [] }]));

  calls.filter((call) => call.type === type).forEach((call) => {
    const id = idOf(call);
    let group = [...groups.values()].find((candidate) => candidate.id === id);
    if (!group) {
      group = { ...unlisted(id), calls: [] };
      groups.set(group.testId, group);
    }
    group.calls.push(call);
  });

  return { groups: [...groups.values()], offered: offered.length };
};

const filterGroups = (groups, term) => {
  const needle = term.trim().toLowerCase();
  if (!needle) return groups;
  const matches = (text) => Boolean(text?.toLowerCase().includes(needle));

  return groups.flatMap((group) => {
    if (matches(group.label) || matches(group.id) || matches(group.description)) return [group];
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
  const targetKey = getMcpTarget(item, connection)?.key;
  const sections = SECTIONS.map((section) => ({ ...section, ...groupSection(section, lists, allCalls) }));
  const offersNothing = lists && !lists.errors && sections.every(({ groups }) => !groups.length);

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
        placeholder="Search"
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

      {!lists && !allCalls.length && <p className="muted">Connect to see what can be called</p>}
      {offersNothing && <p className="muted">The server lists no tools, resources or prompts</p>}

      {sections.map(({ type, title, groups, offered }) => {
        const shown = filterGroups(groups, search);
        if (!shown.length) return null;

        return (
          <section key={type}>
            <h3>{lists ? `${title} (${offered})` : title}</h3>
            <ul>
              {shown.map((group) => (
                <li key={group.testId}>
                  <button
                    type="button"
                    className={`entry ${targetKey === group.key ? 'active' : ''}`}
                    data-testid={group.testId}
                    title={group.id}
                    onClick={() => pick(group.target)}
                  >
                    <span className="name">{group.label}</span>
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
          </section>
        );
      })}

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
