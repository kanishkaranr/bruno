// A server's lists end up in calls: addresses, argument names, fixed choices. A {{variable}} that
// arrives that way is sent as written, so that a server cannot ask Bruno for a value.

// The one reading of where a variable starts and ends, shared with the code that fills arguments.
const PLACEHOLDER_SOURCE = '\\{\\{[^{}]*\\}\\}';
const VARIABLE = new RegExp(`(${PLACEHOLDER_SOURCE})`);
const DESCRIPTIVE_KEYS = ['description', 'title', '$comment'];
const VALUE_KEYS = ['default', 'examples', 'enum', 'const'];

// Every name and value of a schema, leaving out the text that only describes it. Under a key that
// holds values, nothing is a description.
const schemaStrings = (node, isValue = false) => {
  if (typeof node === 'string') return [node];
  if (!node || typeof node !== 'object') return [];

  return Object.entries(node).flatMap(([key, value]) => {
    if (!isValue && DESCRIPTIVE_KEYS.includes(key) && typeof value === 'string') return [];
    return [key, ...schemaStrings(value, isValue || VALUE_KEYS.includes(key))];
  });
};

const findServerVariables = ({ tools = [], resources = [], resourceTemplates = [], prompts = [] }) => {
  const sendable = [
    ...resources.map((resource) => resource.uri),
    ...resourceTemplates.map((template) => template.uriTemplate),
    ...prompts.flatMap((prompt) => (prompt.arguments || []).map((argument) => argument.name)),
    ...tools.flatMap((tool) => schemaStrings(tool.inputSchema))
  ];

  // Splitting on a capturing pattern puts the variables at the odd positions.
  return sendable.flatMap((text) => String(text).split(VARIABLE).filter((part, index) => index % 2));
};

const keepAsWritten = (interpolate, variables) => (text) => {
  if (!variables.size) return interpolate(text);

  return String(text ?? '')
    .split(VARIABLE)
    .map((part) => (variables.has(part) ? part : interpolate(part)))
    .join('');
};

module.exports = { PLACEHOLDER_SOURCE, findServerVariables, keepAsWritten };
