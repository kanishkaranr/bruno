import { parseUriTemplate } from './index';

describe('parseUriTemplate', () => {
  it('expands a simple expression, percent-encoding the value', () => {
    const template = parseUriTemplate('notes://{a}/x');

    expect(template.names).toEqual(['a']);
    expect(template.expand({ a: 'b c/d(e)' })).toBe('notes://b%20c%2Fd%28e%29/x');
  });

  it('keeps reserved characters for {+a}', () => {
    expect(parseUriTemplate('file:///{+path}').expand({ path: 'dir/a b#1' })).toBe('file:///dir/a%20b#1');
  });

  it('expands a query expression, leaving out empty values', () => {
    const template = parseUriTemplate('db://rows{?limit,after}');

    expect(template.names).toEqual(['limit', 'after']);
    expect(template.expand({ limit: '5', after: 'a&b' })).toBe('db://rows?limit=5&after=a%26b');
    expect(template.expand({ after: 'z' })).toBe('db://rows?after=z');
    expect(template.expand({})).toBe('db://rows');
  });

  it('leaves Bruno variables alone, in the template and in values', () => {
    const template = parseUriTemplate('{{base}}/items/{id}');

    expect(template.names).toEqual(['id']);
    expect(template.expand({ id: '{{itemId}} 1' })).toBe('{{base}}/items/{{itemId}}%201');
  });

  it('takes a URI without expressions as it is', () => {
    const template = parseUriTemplate('notes://one');

    expect(template.names).toEqual([]);
    expect(template.expand({})).toBe('notes://one');
  });

  it.each(['{#a}', '{/a}', '{.a}', '{;a}', '{&a}', '{a*}', '{a:3}', '{}', 'a{b', 'a}b'])(
    'does not offer a form for %j',
    (template) => {
      expect(parseUriTemplate(template)).toBeNull();
    }
  );
});
