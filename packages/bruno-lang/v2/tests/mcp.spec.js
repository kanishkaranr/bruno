const fs = require('fs');
const path = require('path');
const bruToJson = require('../src/bruToJson');
const jsonToBru = require('../src/jsonToBru');

const fixture = fs.readFileSync(path.join(__dirname, 'fixtures', 'mcp.bru'), 'utf8').replace(/\r\n/g, '\n');

// jsonToBru removes meta.tags from the object it is given.
const writeAndRead = (json) => bruToJson(jsonToBru(structuredClone(json)));

const call = (overrides) => ({
  title: 'Call',
  type: 'tool',
  name: 'echo',
  uri: '',
  arguments: '',
  selected: false,
  ...overrides
});

const withCall = (overrides) => ({
  meta: { name: 'Server', type: 'mcp', seq: '1' },
  mcp: { transport: 'http', url: 'https://mcp.test/mcp', auth: 'none' },
  body: { mode: 'mcp', mcp: [call(overrides)] }
});

describe('mcp blocks', () => {
  it('parses a server with its arguments, environment and saved call', () => {
    const output = bruToJson(fixture);

    expect(output.meta).toMatchObject({ name: 'Orders server', type: 'mcp' });
    expect(output.mcp).toEqual({
      transport: 'stdio',
      command: 'npx',
      cwd: '.',
      args: ['-y', 'some-mcp-server'],
      env: [
        { name: 'API_KEY', value: '{{apiKey}}', enabled: true },
        { name: 'DEBUG', value: '1', enabled: false }
      ]
    });
    expect(output.body).toEqual({
      mode: 'mcp',
      mcp: [call({ title: 'admin user', name: 'get_user', selected: true, arguments: '{ "id": "{{userId}}" }' })]
    });
  });

  it('writes the same text back', () => {
    expect(jsonToBru(bruToJson(fixture))).toBe(jsonToBru(bruToJson(jsonToBru(bruToJson(fixture)))));
    expect(writeAndRead(bruToJson(fixture))).toEqual(bruToJson(fixture));
  });

  it('keeps several saved calls in order', () => {
    const json = withCall({});
    json.body.mcp.push(call({ title: 'Note', type: 'resource', name: '', uri: 'notes://one' }));

    expect(writeAndRead(json).body.mcp).toEqual(json.body.mcp);
  });

  it.each([
    ['a plain argument', 'a b'],
    ['an empty argument', ''],
    ['a bracketed argument', '[x]'],
    ['a lone bracket', '['],
    ['a closing brace', '}'],
    ['surrounding spaces', '  padded  '],
    ['several lines', 'first\n  second\n'],
    ['a leading text-block delimiter', '\'\'\''],
    ['an inner text-block delimiter', 'a\'\'\'b'],
    ['a Windows path', 'C:\\Program Files\\server']
  ])('keeps %s unchanged', (_, arg) => {
    const json = { meta: { name: 'Server', type: 'mcp' }, mcp: { transport: 'stdio', command: 'x', args: ['first', arg, 'last'] } };

    expect(writeAndRead(json).mcp.args).toEqual(['first', arg, 'last']);
  });

  const hostile = ['\'\'\'', '\'\'\'\'', '\'\'\'\'\'', 'a\n\'\'\'\n}\nb'];
  for (const backslashes of [1, 2, 3, 4]) {
    const run = '\\'.repeat(backslashes);
    hostile.push(`{"v": "${run}"}`, `{\n  "v": "${run}'''${run}"\n}`, `${run}'`, `'${run}`);
  }

  it.each(hostile)('keeps call arguments %j unchanged and the file readable', (args) => {
    const json = withCall({ arguments: args });
    json.body.mcp.push(call({ title: 'After', arguments: '{}' }));

    expect(writeAndRead(json).body.mcp).toEqual(json.body.mcp);
  });

  it.each(['title', 'name', 'uri'])('keeps a saved call %s that looks like a text block', (field) => {
    const json = withCall({ [field]: '\'\'\'' });
    json.body.mcp.push(call({ title: 'After' }));

    expect(writeAndRead(json).body.mcp).toEqual(json.body.mcp);
  });
});
