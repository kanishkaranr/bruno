import { buildFormModel, canShowAsForm, setAtPath, coerceInput, modelFromPromptArguments, initialArguments } from './index';
import { Placeholder } from '../arguments-text';

const object = (properties, extra) => ({ type: 'object', properties, ...extra });
const field = (schema, extra) => buildFormModel(object({ f: schema }, extra)).children[0];

describe('buildFormModel', () => {
  it('describes each property, marking required ones', () => {
    const model = buildFormModel(object({ id: { type: 'string', description: 'Order id', default: 'a' } }, { required: ['id'] }));

    expect(model.kind).toBe('object');
    expect(model.children[0]).toMatchObject({
      path: ['id'],
      label: 'id',
      kind: 'string',
      required: true,
      description: 'Order id',
      default: 'a'
    });
  });

  it.each(['number', 'integer', 'boolean'])('keeps the %s type', (type) => {
    expect(field({ type })).toMatchObject({ kind: type, required: false });
  });

  it.each([
    ['anyOf with null', { anyOf: [{ type: 'string' }, { type: 'null' }] }],
    ['oneOf with null', { oneOf: [{ type: 'null' }, { type: 'string' }] }],
    ['a nullable type list', { type: ['string', 'null'] }]
  ])('reads %s as the other type', (_, schema) => {
    expect(field(schema)).toMatchObject({ kind: 'string' });
  });

  it('offers enum values as options', () => {
    expect(field({ type: 'string', enum: ['asc', 'desc'] })).toMatchObject({ kind: 'enum', options: ['asc', 'desc'] });
  });

  it('builds nested objects and arrays', () => {
    const model = field(object({ tags: { type: 'array', items: { type: 'string' } } }));

    expect(model.kind).toBe('object');
    expect(model.children[0]).toMatchObject({ path: ['f', 'tags'], kind: 'array', item: { kind: 'string' } });
  });

  it('resolves local references', () => {
    const model = buildFormModel(object(
      { user: { $ref: '#/$defs/User', description: 'Who' } },
      { $defs: { User: object({ name: { type: 'string' } }) } }
    ));

    expect(model.children[0]).toMatchObject({ kind: 'object', description: 'Who', children: [{ path: ['user', 'name'] }] });
  });

  it.each([
    ['a union', { anyOf: [{ type: 'string' }, { type: 'number' }] }],
    ['allOf', { allOf: [{ type: 'string' }] }],
    ['a missing type', { description: 'anything' }],
    ['a mixed type list', { type: ['string', 'number'] }],
    ['a free-form object', { type: 'object' }],
    ['an array without items', { type: 'array' }],
    ['an unknown reference', { $ref: '#/$defs/Missing' }],
    ['a remote reference', { $ref: 'https://example.com/schema.json' }],
    ['a boolean schema', true],
    ['null', null]
  ])('falls back to JSON for %s', (_, schema) => {
    expect(field(schema)).toMatchObject({ kind: 'json' });
  });

  it('stops at a recursive reference', () => {
    const model = buildFormModel(object(
      { node: { $ref: '#/$defs/Node' } },
      { $defs: { Node: object({ next: { $ref: '#/$defs/Node' } }) } }
    ));

    expect(model.children[0].children[0]).toMatchObject({ kind: 'json' });
  });

  it('stops after five levels', () => {
    let schema = { type: 'string' };
    for (let level = 0; level < 8; level++) schema = object({ n: schema });

    let node = buildFormModel(schema);
    let depth = 0;
    while (node.children) {
      node = node.children[0];
      depth++;
    }

    expect(depth).toBe(6);
    expect(node.kind).toBe('json');
  });

  it('shows an object with more than 200 properties as JSON', () => {
    const properties = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`p${i}`, { type: 'string' }]));

    expect(buildFormModel(object(properties))).toMatchObject({ kind: 'json' });
  });

  it.each([undefined, null, 'x', 5, [], {}])('shows the schema %j as JSON without throwing', (schema) => {
    expect(buildFormModel(schema)).toMatchObject({ kind: 'json', path: [] });
  });
});

describe('canShowAsForm', () => {
  const model = buildFormModel(object({
    s: { type: 'string' },
    n: { type: 'integer' },
    b: { type: 'boolean' },
    e: { type: 'string', enum: ['asc'] },
    o: object({ inner: { type: 'string' } }),
    a: { type: 'array', items: { type: 'number' } },
    j: {}
  }));

  it('accepts values that fit the schema, including variables', () => {
    const value = { s: 'x', n: new Placeholder('{{n}}'), b: true, e: 'asc', o: { inner: 'y' }, a: [1, 2], j: { any: [null] } };

    expect(canShowAsForm(model, value)).toEqual({ ok: true });
  });

  it('accepts no arguments', () => {
    expect(canShowAsForm(model, {})).toEqual({ ok: true });
  });

  it.each([
    ['a key that is not in the schema', { other: 1 }, 'other'],
    ['a nested key that is not in the schema', { o: { other: 1 } }, 'other'],
    ['text in a number field', { n: 'abc' }, 'n'],
    ['a number in a text field', { s: 1 }, 's'],
    ['a value outside the enum', { e: 'up' }, 'e'],
    ['a list where an object belongs', { o: [] }, 'o'],
    ['a wrong list element', { a: [1, 'x'] }, 'a'],
    ['null', { s: null }, 's']
  ])('refuses %s and says where', (_, value, name) => {
    const result = canShowAsForm(model, value);

    expect(result.ok).toBe(false);
    expect(result.reason).toContain(name);
  });

  it('refuses arguments that are not an object', () => {
    expect(canShowAsForm(model, [1]).ok).toBe(false);
  });

  it('refuses a schema that has no form', () => {
    expect(canShowAsForm(buildFormModel(undefined), {}).ok).toBe(false);
  });
});

describe('setAtPath', () => {
  const value = { a: { b: 1 }, list: [1, 2, 3] };

  it('returns a copy with the value set, creating parents', () => {
    expect(setAtPath(value, ['a', 'c'], 2)).toEqual({ a: { b: 1, c: 2 }, list: [1, 2, 3] });
    expect(setAtPath({}, ['x', 'y'], 1)).toEqual({ x: { y: 1 } });
    expect(setAtPath({}, ['items', 0, 'id'], 1)).toEqual({ items: [{ id: 1 }] });
    expect(value).toEqual({ a: { b: 1 }, list: [1, 2, 3] });
  });

  it('removes the key or list element when the value is undefined', () => {
    expect(setAtPath(value, ['a', 'b'], undefined)).toEqual({ a: {}, list: [1, 2, 3] });
    expect(setAtPath(value, ['list', 1], undefined)).toEqual({ a: { b: 1 }, list: [1, 3] });
  });

  it('keeps variables as they are', () => {
    const placeholder = new Placeholder('{{n}}');

    expect(setAtPath({ n: placeholder }, ['s'], 'x').n).toBe(placeholder);
  });
});

describe('coerceInput', () => {
  const node = (kind, extra) => ({ kind, ...extra });

  it.each(['string', 'number', 'integer', 'boolean', 'enum'])('treats empty %s input as not given', (kind) => {
    expect(coerceInput(node(kind, { options: ['a'] }), '')).toBeUndefined();
  });

  it('converts numbers and booleans', () => {
    expect(coerceInput(node('integer'), '5')).toBe(5);
    expect(coerceInput(node('number'), '-1.5e2')).toBe(-150);
    expect(coerceInput(node('boolean'), 'false')).toBe(false);
    expect(coerceInput(node('enum', { options: [1, 2] }), '2')).toBe(2);
  });

  it('keeps variables unquoted outside text fields', () => {
    expect(coerceInput(node('number'), '{{x}}')).toBeInstanceOf(Placeholder);
    expect(coerceInput(node('boolean'), '{{x}}')).toBeInstanceOf(Placeholder);
    expect(coerceInput(node('string'), '{{x}}')).toBe('{{x}}');
  });

  it.each(['abc', '-', '5.', '12345678901234567890', '1e400'])('sends the number input %j as typed', (raw) => {
    expect(coerceInput(node('integer'), raw)).toBe(raw);
  });
});

describe('modelFromPromptArguments', () => {
  it('makes a text field per prompt argument', () => {
    const model = modelFromPromptArguments([{ name: 'topic', description: 'About', required: true }, { name: 'tone' }]);

    expect(model.kind).toBe('object');
    expect(model.children).toMatchObject([
      { path: ['topic'], label: 'topic', kind: 'string', required: true, description: 'About' },
      { path: ['tone'], kind: 'string', required: false }
    ]);
  });

  it('copes with a prompt that takes nothing', () => {
    expect(modelFromPromptArguments(undefined).children).toEqual([]);
  });
});

describe('initialArguments', () => {
  it('starts required booleans as false, including inside required groups', () => {
    const model = buildFormModel(object(
      {
        force: { type: 'boolean' },
        dryRun: { type: 'boolean' },
        options: object({ deep: { type: 'boolean' } }, { required: ['deep'] }),
        extra: object({ deep: { type: 'boolean' } }, { required: ['deep'] })
      },
      { required: ['force', 'options'] }
    ));

    expect(initialArguments(model)).toEqual({ force: false, options: { deep: false } });
  });

  it('is empty when nothing has to be filled', () => {
    expect(initialArguments(buildFormModel(undefined))).toEqual({});
  });
});
