const { interpolate: interpolateText } = require('@usebruno/common');
const interpolateMcpArguments = require('./interpolate-mcp-arguments');

const variables = { quote: 'say "hi"\\now\n', count: '5', filter: '{"tag": "a"}', empty: '' };
const interpolate = (str) => interpolateText(str, variables);
const run = (text) => interpolateMcpArguments(text, interpolate);

describe('interpolateMcpArguments', () => {
  it('escapes a quoted placeholder so any value stays inside its string', () => {
    expect(run('{"text": "{{quote}}"}')).toEqual({ text: 'say "hi"\\now\n' });
  });

  it('inserts an unquoted placeholder raw', () => {
    expect(run('{"count": {{count}}, "filter": {{filter}}}')).toEqual({ count: 5, filter: { tag: 'a' } });
  });

  it('tells quoted from unquoted after an escaped quote', () => {
    expect(run('{"a": "\\"", "b": {{count}}, "c": "n={{count}}"}')).toEqual({ a: '"', b: 5, c: 'n=5' });
  });

  it('leaves an unknown quoted placeholder as written', () => {
    expect(run('{"a": "{{missing}}"}')).toEqual({ a: '{{missing}}' });
  });

  it.each(['', '  ', undefined])('treats %j as no arguments', (text) => {
    expect(run(text)).toEqual({});
  });

  it('names an unquoted placeholder that has no value', () => {
    expect(() => run('{"a": {{missing}}}')).toThrow('{{missing}} has no value');
  });

  it('reports text that is not JSON once variables are filled', () => {
    expect(() => run('{"a": {{empty}}}')).toThrow(/not valid JSON/);
  });

  it.each(['[1]', '"text"', '5', 'null'])('rejects %s because arguments are an object', (text) => {
    expect(() => run(text)).toThrow('Arguments must be a JSON object');
  });

  it.each(['9007199254740993', '-9007199254740993', '1e400'])('refuses to round the number %s', (number) => {
    expect(() => run(`{"id": [${number}]}`)).toThrow(number);
  });

  it('keeps large digits inside strings and ordinary decimals', () => {
    expect(run('{"id": "9007199254740993", "n": -1.5e3}')).toEqual({ id: '9007199254740993', n: -1500 });
  });
});
