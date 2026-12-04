// Turns a tool's JSON Schema into the tree of fields the argument form renders. Anything the form
// cannot represent becomes a 'json' node, edited as text.
import { Placeholder } from '../arguments-text';

const MAX_DEPTH = 5;
const MAX_FIELDS = 200;
const PRIMITIVE_TYPES = ['string', 'number', 'integer', 'boolean'];
const VARIABLE = /^\s*\{\{[^{}]+\}\}\s*$/;
const JSON_NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;

const isPlainObject = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Placeholder);

const resolvePointer = (root, ref) => {
  if (!ref.startsWith('#/')) return undefined;
  return ref
    .slice(2)
    .split('/')
    .reduce((node, part) => node?.[part.replace(/~1/g, '/').replace(/~0/g, '~')], root);
};

// Follows local references and "X or null" unions down to the schema that decides the field kind.
const unwrap = (schema, root, refs) => {
  if (!isPlainObject(schema)) return { schema: null, refs };

  const { $ref, anyOf, oneOf, ...siblings } = schema;

  if ($ref !== undefined) {
    if (typeof $ref !== 'string' || refs.includes($ref)) return { schema: null, refs };
    const target = resolvePointer(root, $ref);
    return isPlainObject(target) ? unwrap({ ...target, ...siblings }, root, [...refs, $ref]) : { schema: null, refs };
  }

  const union = anyOf || oneOf;
  if (union !== undefined) {
    const others = Array.isArray(union) ? union.filter((option) => option?.type !== 'null') : [];
    const isNullable = others.length === 1 && union.length === 2;
    return isNullable && isPlainObject(others[0])
      ? unwrap({ ...others[0], ...siblings }, root, refs)
      : { schema: null, refs };
  }

  if (schema.allOf !== undefined) return { schema: null, refs };

  if (Array.isArray(schema.type)) {
    const others = schema.type.filter((type) => type !== 'null');
    return { schema: others.length === 1 ? { ...schema, type: others[0] } : null, refs };
  }

  return { schema, refs };
};

const buildNode = (rawSchema, context, { path, label, required, depth, refs }) => {
  const { schema, refs: seen } = unwrap(rawSchema, context.root, refs);
  const source = schema || (isPlainObject(rawSchema) ? rawSchema : {});
  const node = {
    path,
    label,
    kind: 'json',
    required,
    ...(typeof source.description === 'string' && { description: source.description }),
    ...(source.default !== undefined && { default: source.default })
  };

  if (!schema || depth > MAX_DEPTH) return node;

  if (Array.isArray(schema.enum)) {
    const options = schema.enum.filter((option) => ['string', 'number', 'boolean'].includes(typeof option));
    return options.length ? { ...node, kind: 'enum', options } : node;
  }

  if (PRIMITIVE_TYPES.includes(schema.type)) return { ...node, kind: schema.type };

  const child = (childSchema, options) =>
    buildNode(childSchema, context, { ...options, depth: depth + 1, refs: seen });

  if (schema.type === 'array' && isPlainObject(schema.items)) {
    // '*' stands for the element index.
    return { ...node, kind: 'array', item: child(schema.items, { path: [...path, '*'], label, required: true }) };
  }

  if (schema.type === 'object' && isPlainObject(schema.properties)) {
    const entries = Object.entries(schema.properties);
    if (entries.length > context.fieldsLeft) return node;
    context.fieldsLeft -= entries.length;

    const requiredNames = Array.isArray(schema.required) ? schema.required : [];
    const children = entries.map(([name, property]) =>
      child(property, { path: [...path, name], label: name, required: requiredNames.includes(name) })
    );
    return { ...node, kind: 'object', children };
  }

  return node;
};

export const buildFormModel = (inputSchema) => {
  const context = { root: inputSchema, fieldsLeft: MAX_FIELDS };
  return buildNode(inputSchema, context, { path: [], label: '', required: true, depth: 0, refs: [] });
};

export const modelFromPromptArguments = (args) => ({
  path: [],
  label: '',
  kind: 'object',
  required: true,
  children: (args || []).map(({ name, description, required }) => ({
    path: [name],
    label: name,
    kind: 'string',
    required: Boolean(required),
    ...(description && { description })
  }))
});

// A required checkbox looks the same unchecked as untouched, so a new set of arguments sends false.
export const initialArguments = (model) => {
  const required = (model.children || []).filter((child) => child.required);

  return Object.fromEntries(
    required.flatMap((child) => {
      if (child.kind === 'boolean') return [[child.label, false]];
      const nested = child.kind === 'object' ? initialArguments(child) : {};
      return Object.keys(nested).length ? [[child.label, nested]] : [];
    })
  );
};

const FITS = {
  string: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number',
  integer: (value) => Number.isInteger(value),
  boolean: (value) => typeof value === 'boolean',
  enum: (value, node) => node.options.includes(value) || (typeof value === 'string' && VARIABLE.test(value)),
  object: isPlainObject,
  array: Array.isArray
};

const findMisfit = (node, value, name) => {
  if (node.kind === 'json' || value === undefined || value instanceof Placeholder) return null;
  if (!FITS[node.kind](value, node)) return `"${name}" does not match the type in the tool's schema`;

  if (node.kind === 'object') {
    const children = new Map(node.children.map((child) => [child.label, child]));
    for (const [key, entry] of Object.entries(value)) {
      const child = children.get(key);
      if (!child) return `"${key}" is not in the tool's schema`;
      const misfit = findMisfit(child, entry, key);
      if (misfit) return misfit;
    }
  }

  if (node.kind === 'array') {
    for (const [index, entry] of value.entries()) {
      const misfit = findMisfit(node.item, entry, `${name}[${index}]`);
      if (misfit) return misfit;
    }
  }

  return null;
};

export const canShowAsForm = (model, value) => {
  if (model.kind !== 'object') return { ok: false, reason: 'This schema cannot be shown as a form' };

  const reason = findMisfit(model, value, 'arguments');
  return reason ? { ok: false, reason } : { ok: true };
};

export const setAtPath = (value, path, next) => {
  if (!path.length) return next;

  const [key, ...rest] = path;
  const base = value ?? (typeof key === 'number' ? [] : {});
  const copy = Array.isArray(base) ? [...base] : { ...base };
  const child = rest.length ? setAtPath(copy[key] ?? (typeof rest[0] === 'number' ? [] : {}), rest, next) : next;

  if (child !== undefined) {
    copy[key] = child;
  } else if (Array.isArray(copy)) {
    copy.splice(key, 1);
  } else {
    delete copy[key];
  }

  return copy;
};

// Input that cannot be converted exactly is sent as typed, so the server's answer to it is visible.
export const coerceInput = (node, rawString) => {
  if (rawString === '') return undefined;
  if (node.kind === 'string') return rawString;

  if (node.kind === 'enum') {
    const option = node.options.find((candidate) => String(candidate) === rawString);
    return option ?? rawString;
  }

  if (VARIABLE.test(rawString)) return new Placeholder(rawString.trim());

  if (node.kind === 'boolean' && (rawString === 'true' || rawString === 'false')) return rawString === 'true';

  if ((node.kind === 'number' || node.kind === 'integer') && JSON_NUMBER.test(rawString)) {
    const number = Number(rawString);
    const isExact = Number.isFinite(number) && (!Number.isInteger(number) || Number.isSafeInteger(number));
    return isExact ? number : rawString;
  }

  return rawString;
};
