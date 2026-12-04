import { addCall, getMcpTarget, getSavedCalls, renameCall, selectCall, setCallArguments, setCallUri } from './index';

// The nanoid stub used by Jest has no `customAlphabet`.
jest.mock('utils/common', () => ({ uuid: () => 'new'.padStart(21, 'u') }));

const call = (uid, patch) => ({ uid, title: uid, type: 'tool', name: 'echo', uri: '', arguments: '{}', selected: false, ...patch });
const itemWith = (calls) => ({ uid: 'item1', request: { body: { mode: 'mcp', mcp: calls } } });

const echo = {
  name: 'echo',
  inputSchema: { type: 'object', properties: { text: { type: 'string' }, loud: { type: 'boolean' } }, required: ['loud'] }
};
const connection = (patch) => ({ target: null, drafts: {}, lists: { tools: [echo] }, ...patch });

describe('saved calls', () => {
  it('reads them from the draft when there is one', () => {
    const item = { ...itemWith([call('a')]), draft: itemWith([call('b')]) };

    expect(getSavedCalls(item).map(({ uid }) => uid)).toEqual(['b']);
  });

  it('adds a call as the selected one', () => {
    const added = { title: 'hello', type: 'tool', name: 'echo', arguments: '{"n": {{n}}}' };
    const { calls, uid } = addCall([call('a', { selected: true })], added);

    expect(calls).toEqual([
      call('a'),
      { uid, title: 'hello', type: 'tool', name: 'echo', uri: '', arguments: '{"n": {{n}}}', selected: true }
    ]);
  });

  it('selects, renames and edits one call', () => {
    const calls = [call('a', { selected: true }), call('b')];

    expect(selectCall(calls, 'b').map(({ selected }) => selected)).toEqual([false, true]);
    expect(renameCall(calls, 'b', 'Second')[1].title).toBe('Second');
    expect(setCallArguments(calls, 'b', '{"x":1}')[1].arguments).toBe('{"x":1}');
    expect(setCallArguments(calls, 'b', '{"x":1}')[0]).toBe(calls[0]);
    expect(setCallUri(calls, 'b', 'notes://two')[1].uri).toBe('notes://two');
  });
});

describe('getMcpTarget', () => {
  it('is nothing until a tool or call is picked', () => {
    expect(getMcpTarget(itemWith([call('a')]), connection())).toBeNull();
    expect(getMcpTarget(itemWith([]), undefined)).toBeNull();
  });

  it('starts a picked tool with its required checkboxes, then keeps what was typed', () => {
    const picked = getMcpTarget(itemWith([]), connection({ target: { toolName: 'echo' } }));

    expect(picked.key).toBe('tool:echo');
    expect(picked.tool).toBe(echo);
    expect(picked.saved).toBeUndefined();
    expect(JSON.parse(picked.call.arguments)).toEqual({ loud: false });

    const typed = connection({ target: { toolName: 'echo' }, drafts: { 'tool:echo': '' } });

    expect(getMcpTarget(itemWith([]), typed).call).toEqual({ type: 'tool', name: 'echo', arguments: '' });
  });

  it('is the picked saved call', () => {
    const saved = call('b', { arguments: '{"text":"hi"}' });

    const target = getMcpTarget(itemWith([call('a'), saved]), connection({ target: { callUid: 'b' } }));

    expect(target).toMatchObject({ key: 'call:b', saved, tool: echo });
    expect(target.call).toEqual({ type: 'tool', name: 'echo', uri: '', arguments: '{"text":"hi"}' });
  });

  it('falls back to the call marked selected, also while disconnected', () => {
    const item = itemWith([call('a', { selected: true })]);

    expect(getMcpTarget(item, undefined).key).toBe('call:a');
    expect(getMcpTarget(item, connection({ target: { callUid: 'gone' } })).key).toBe('call:a');
    expect(getMcpTarget(item, connection({ target: { toolName: 'echo' } })).key).toBe('tool:echo');
  });
});

describe('getMcpTarget for resources and prompts', () => {
  const note = { uri: 'notes://one', name: 'First note' };
  const template = { uriTemplate: 'notes://{id}', name: 'Note by id' };
  const unsupported = { uriTemplate: 'notes://{#id}', name: 'Fragment' };
  const greet = { name: 'greet', arguments: [{ name: 'name', required: true }] };
  const lists = { tools: [], resources: [note], resourceTemplates: [template, unsupported], prompts: [greet] };
  const targetOf = (target, drafts = {}) => getMcpTarget(itemWith([]), { target, drafts, lists });

  it('reads a picked resource, or the address typed over it', () => {
    expect(targetOf({ resourceUri: 'notes://one' })).toEqual({
      key: 'resource:notes://one',
      resource: note,
      call: { type: 'resource', uri: 'notes://one' }
    });
    expect(targetOf({ resourceUri: 'notes://one' }, { 'resource:notes://one': 'notes://{{id}}' }).call.uri).toBe('notes://{{id}}');
  });

  it.each([
    [undefined, 'notes://'],
    ['{"id": "a b"}', 'notes://a%20b'],
    ['{"id": 7}', 'notes://7'],
    ['{"id": "{{noteId}}"}', 'notes://{{noteId}}'],
    ['{"id": {{noteId}}}', 'notes://{{noteId}}'],
    ['{"id":', 'notes://{id}']
  ])('expands a template filled with %j to %s', (draft, uri) => {
    const picked = targetOf({ templateUri: 'notes://{id}' }, draft === undefined ? {} : { 'template:notes://{id}': draft });

    expect(picked.key).toBe('template:notes://{id}');
    expect(picked.template.names).toEqual(['id']);
    expect(picked.call).toEqual({ type: 'resource', uri });
    expect(picked.values).toBe(draft ?? '');
  });

  it('lets the address of a template it cannot expand be edited', () => {
    const picked = targetOf({ templateUri: 'notes://{#id}' });

    expect(picked.template).toBeUndefined();
    expect(picked.call).toEqual({ type: 'resource', uri: 'notes://{#id}' });
    expect(targetOf({ templateUri: 'notes://{#id}' }, { 'template:notes://{#id}': 'notes://#5' }).call.uri).toBe('notes://#5');
  });

  it('gets a picked prompt with what was typed', () => {
    expect(targetOf({ promptName: 'greet' })).toEqual({
      key: 'prompt:greet',
      prompt: greet,
      call: { type: 'prompt', name: 'greet', arguments: '' }
    });
    expect(targetOf({ promptName: 'greet' }, { 'prompt:greet': '{"name":"Ann"}' }).call.arguments).toBe('{"name":"Ann"}');
  });

  it('opens saved resource and prompt calls, with what the server says about them', () => {
    const calls = [
      call('r', { type: 'resource', name: '', uri: 'notes://one', arguments: '' }),
      call('p', { type: 'prompt', name: 'greet', arguments: '{"name":"Ann"}', selected: true })
    ];

    expect(getMcpTarget(itemWith(calls), { target: { callUid: 'r' }, lists })).toMatchObject({
      key: 'call:r',
      resource: note,
      call: { type: 'resource', uri: 'notes://one' }
    });
    expect(getMcpTarget(itemWith(calls), undefined)).toMatchObject({
      key: 'call:p',
      call: { type: 'prompt', name: 'greet', arguments: '{"name":"Ann"}' }
    });
  });
});
