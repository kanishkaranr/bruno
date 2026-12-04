// The calls saved in an MCP request, and which one is being edited.
import get from 'lodash/get';
import mapValues from 'lodash/mapValues';
import { uuid } from 'utils/common';
import { parseArguments, serializeArguments, Placeholder } from '../arguments-text';
import { buildFormModel, initialArguments } from '../schema-form';
import { parseUriTemplate } from '../uri-template';

export const getSavedCalls = (item) => get(item.draft || item, 'request.body.mcp') || [];

export const selectCall = (calls, uid) => calls.map((call) => ({ ...call, selected: call.uid === uid }));

const patchCall = (calls, uid, patch) => calls.map((call) => (call.uid === uid ? { ...call, ...patch } : call));

export const renameCall = (calls, uid, title) => patchCall(calls, uid, { title });

export const setCallArguments = (calls, uid, text) => patchCall(calls, uid, { arguments: text });

export const setCallUri = (calls, uid, uri) => patchCall(calls, uid, { uri });

export const addCall = (calls, { title, type, name = '', uri = '', arguments: args = '' }) => {
  const uid = uuid();
  const added = { uid, title, type, name, uri, arguments: args };
  return { calls: selectCall([...calls, added], uid), uid };
};

const initialText = (schema) => {
  const initial = initialArguments(buildFormModel(schema));
  return Object.keys(initial).length ? serializeArguments(initial) : '';
};

// The address a template makes from what was typed. Text that is not JSON yet leaves it unfilled.
const expandTemplate = (uriTemplate, parsed, text) => {
  const typed = parseArguments(text);
  if (!typed.ok) return uriTemplate;
  return parsed.expand(mapValues(typed.value, (value) => (value instanceof Placeholder ? value.raw : value)));
};

const findByName = (list, name) => list?.find((candidate) => candidate.name === name);

// What the server says about the thing a call names.
const describeCall = ({ type, name, uri }, lists) => {
  const found = {
    tool: () => findByName(lists?.tools, name),
    resource: () => lists?.resources?.find((candidate) => candidate.uri === uri),
    prompt: () => findByName(lists?.prompts, name)
  }[type]();

  return found ? { [type]: found } : {};
};

const savedTarget = (saved, lists) => {
  const { type, name, uri, arguments: args } = saved;
  return { key: `call:${saved.uid}`, ...describeCall(saved, lists), saved, call: { type, name, uri, arguments: args } };
};

// A picked entry of the server's lists, with what has been typed for it so far.
const entryTarget = ({ toolName, resourceUri, templateUri, promptName }, drafts, lists) => {
  if (toolName) {
    const key = `tool:${toolName}`;
    const described = describeCall({ type: 'tool', name: toolName }, lists);
    const args = drafts?.[key] ?? initialText(described.tool?.inputSchema);
    return { key, ...described, call: { type: 'tool', name: toolName, arguments: args } };
  }

  if (promptName) {
    const key = `prompt:${promptName}`;
    const call = { type: 'prompt', name: promptName, arguments: drafts?.[key] ?? '' };
    return { key, ...describeCall(call, lists), call };
  }

  if (resourceUri) {
    const key = `resource:${resourceUri}`;
    const described = describeCall({ type: 'resource', uri: resourceUri }, lists);
    return { key, ...described, call: { type: 'resource', uri: drafts?.[key] ?? resourceUri } };
  }

  if (templateUri) {
    const key = `template:${templateUri}`;
    const parsed = parseUriTemplate(templateUri);
    const listed = lists?.resourceTemplates?.find((candidate) => candidate.uriTemplate === templateUri);
    const description = listed?.description;

    // A template Bruno cannot expand is edited as the address itself.
    if (!parsed) {
      return { key, description, call: { type: 'resource', uri: drafts?.[key] ?? templateUri } };
    }

    const values = drafts?.[key] ?? '';
    return {
      key,
      description,
      template: { uriTemplate: templateUri, names: parsed.names },
      values,
      call: { type: 'resource', uri: expandTemplate(templateUri, parsed, values) }
    };
  }

  return null;
};

/**
 * What the call editor shows and Send sends: the picked entry or saved call, else the saved call
 * marked selected. `key` identifies its draft and response.
 */
export const getMcpTarget = (item, connection) => {
  const { target, drafts, lists } = connection || {};
  const calls = getSavedCalls(item);

  const picked = calls.find((call) => call.uid === target?.callUid);
  if (picked) return savedTarget(picked, lists);

  const entry = target ? entryTarget(target, drafts, lists) : null;
  if (entry) return entry;

  const selected = calls.find((call) => call.selected);
  return selected ? savedTarget(selected, lists) : null;
};
