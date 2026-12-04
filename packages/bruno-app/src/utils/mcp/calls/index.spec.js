import { addCall, getMcpTarget, getSavedCalls, renameCall, selectCall, setCallArguments } from './index';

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

  it('adds a tool call as the selected one', () => {
    const { calls, uid } = addCall([call('a', { selected: true })], { title: 'hello', name: 'echo', arguments: '{"n": {{n}}}' });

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
