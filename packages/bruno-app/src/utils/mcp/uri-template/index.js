// The subset of RFC 6570 that resource templates commonly use: {name}, {+name} and {?a,b}.

// A Bruno {{variable}} is matched first so that it is never read as a template expression.
const TOKEN = /(\{\{[^{}]*\}\})|\{([^{}]*)\}|([{}])/g;
const VARIABLE_NAME = /^[A-Za-z0-9_%][A-Za-z0-9_.%-]*$/;

const encodeStrict = (text) =>
  encodeURIComponent(text).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

const encodeReserved = (text) =>
  text
    .split(/(%[0-9A-Fa-f]{2})/)
    .map((part, index) => (index % 2 ? part : encodeURI(part).replace(/%5B/g, '[').replace(/%5D/g, ']')))
    .join('');

// Variables are filled in when the request is sent, so they must survive encoding.
const encodeAroundVariables = (value, encode) =>
  String(value)
    .split(/(\{\{[^{}]*\}\})/)
    .map((part, index) => (index % 2 ? part : encode(part)))
    .join('');

const isGiven = (value) => value !== undefined && value !== null && value !== '';

const expandExpression = ({ operator, names }, values) => {
  const given = names.filter((name) => isGiven(values[name]));
  const encode = (name) => encodeAroundVariables(values[name], operator === '+' ? encodeReserved : encodeStrict);

  if (operator === '?') {
    return given.length ? `?${given.map((name) => `${name}=${encode(name)}`).join('&')}` : '';
  }
  return given.map(encode).join(',');
};

export const parseUriTemplate = (template) => {
  const parts = [];
  let position = 0;

  for (const match of template.matchAll(TOKEN)) {
    const [text, variable, expression, strayBrace] = match;
    if (strayBrace) return null;
    if (variable) continue;

    const operator = ['+', '?'].includes(expression[0]) ? expression[0] : '';
    const names = expression.slice(operator.length).split(',');
    if (!names.every((name) => VARIABLE_NAME.test(name))) return null;

    parts.push(template.slice(position, match.index), { operator, names });
    position = match.index + text.length;
  }
  parts.push(template.slice(position));

  return {
    names: [...new Set(parts.flatMap((part) => part.names || []))],
    expand: (values) => parts.map((part) => (typeof part === 'string' ? part : expandExpression(part, values))).join('')
  };
};
