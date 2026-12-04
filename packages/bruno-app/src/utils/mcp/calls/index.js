// The calls saved in an MCP request, and which one is being edited.
import get from 'lodash/get';
import { uuid } from 'utils/common';
import { serializeArguments } from '../arguments-text';
import { buildFormModel, initialArguments } from '../schema-form';

export const getSavedCalls = (item) => get(item.draft || item, 'request.body.mcp') || [];

export const selectCall = (calls, uid) => calls.map((call) => ({ ...call, selected: call.uid === uid }));

const patchCall = (calls, uid, patch) => calls.map((call) => (call.uid === uid ? { ...call, ...patch } : call));

export const renameCall = (calls, uid, title) => patchCall(calls, uid, { title });

export const setCallArguments = (calls, uid, text) => patchCall(calls, uid, { arguments: text });

export const addCall = (calls, { title, name, arguments: args }) => {
  const uid = uuid();
  const added = { uid, title, type: 'tool', name, uri: '', arguments: args };
  return { calls: selectCall([...calls, added], uid), uid };
};

const initialText = (schema) => {
  const initial = initialArguments(buildFormModel(schema));
  return Object.keys(initial).length ? serializeArguments(initial) : '';
};

/**
 * What the call editor shows and Send sends: the picked tool or saved call, else the saved call
 * marked selected. `key` identifies its draft and response.
 */
export const getMcpTarget = (item, connection) => {
  const { target, drafts, lists } = connection || {};
  const calls = getSavedCalls(item).filter((call) => call.type === 'tool');

  const picked = calls.find((call) => call.uid === target?.callUid);
  const pickedTool = !picked && target?.toolName;
  const saved = picked || (!pickedTool && calls.find((call) => call.selected));
  const name = saved ? saved.name : pickedTool;
  if (!name) return null;

  const tool = lists?.tools?.find((candidate) => candidate.name === name);

  if (saved) {
    const { type, uri, arguments: args } = saved;
    return { key: `call:${saved.uid}`, tool, saved, call: { type, name, uri, arguments: args } };
  }

  const key = `tool:${name}`;
  return { key, tool, call: { type: 'tool', name, arguments: drafts?.[key] ?? initialText(tool?.inputSchema) } };
};
