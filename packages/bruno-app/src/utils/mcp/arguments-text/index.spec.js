import { parseArguments, serializeArguments, Placeholder } from './index';

describe('parseArguments', () => {
  it('keeps unquoted variables unquoted through a round trip', () => {
    const { ok, value } = parseArguments('{"n": {{count}}, "s": "{{name}}"}');

    expect(ok).toBe(true);
    expect(value.n).toBeInstanceOf(Placeholder);
    expect(value.s).toBe('{{name}}');
    expect(serializeArguments(value)).toBe('{\n  "n": {{count}},\n  "s": "{{name}}"\n}');
  });

  it('keeps variables inside arrays and nested objects', () => {
    const text = '{\n  "a": [\n    {{one}},\n    {\n      "b": {{two}}\n    }\n  ]\n}';

    expect(serializeArguments(parseArguments(text).value)).toBe(text);
  });

  it('reads braces inside strings as text, also after an escaped quote', () => {
    expect(parseArguments('{"s": "a \\" {{x}} b"}').value).toEqual({ s: 'a " {{x}} b' });
  });

  it.each(['', '   \n'])('reads blank text %j as no arguments', (text) => {
    expect(parseArguments(text)).toEqual({ ok: true, value: {} });
  });

  it('refuses integers that would lose precision, naming the number', () => {
    const result = parseArguments('{"id": 12345678901234567890}');

    expect(result.ok).toBe(false);
    expect(result.reason).toContain('12345678901234567890');
  });

  it('accepts large numbers written as strings', () => {
    expect(parseArguments('{"id": "12345678901234567890"}').ok).toBe(true);
  });

  it.each(['{"a":', '{"a": {{x}', '{ {{key}}: 1 }'])('reports %j as invalid with a reason', (text) => {
    const result = parseArguments(text);

    expect(result.ok).toBe(false);
    expect(result.reason).toEqual(expect.any(String));
  });
});
