// A server's lists end up in calls: addresses, argument names, fixed choices. A {{variable}} that
// arrives that way is sent as written, so that a server cannot ask Bruno for a value.
const VARIABLE = /(\{\{[^}]+\}\})/;
const ANNOTATIONS = ['description', 'title', '$comment', 'pattern', 'default', 'examples'];

// Every name and value of a schema, leaving out the text that only describes it.
const schemaStrings = (node) => {
  if (typeof node === 'string') return [node];
  if (!node || typeof node !== 'object') return [];

  return Object.entries(node).flatMap(([key, value]) => {
    const isAnnotation = ANNOTATIONS.includes(key) && (typeof value === 'string' || key === 'default' || key === 'examples');
    return isAnnotation ? [] : [key, ...schemaStrings(value)];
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
  if (!variables?.size) return interpolate(text);

  return String(text ?? '')
    .split(VARIABLE)
    .map((part) => (variables.has(part) ? part : interpolate(part)))
    .join('');
};

module.exports = { findServerVariables, keepAsWritten };
