const { PLACEHOLDER_SOURCE } = require('./mcp-server-variables');

const PLACEHOLDER = new RegExp(PLACEHOLDER_SOURCE, 'y');
const STRING_OR_NUMBER = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

const fillPlaceholders = (text, interpolate) => {
  let filled = '';
  let inString = false;
  let unresolved;
  let index = 0;

  while (index < text.length) {
    PLACEHOLDER.lastIndex = index;
    const placeholder = PLACEHOLDER.exec(text)?.[0];

    if (placeholder) {
      const value = interpolate(placeholder);
      if (!inString && value === placeholder) unresolved = unresolved || placeholder;
      filled += inString ? JSON.stringify(String(value)).slice(1, -1) : value;
      index += placeholder.length;
    } else if (inString && text[index] === '\\') {
      filled += text.slice(index, index + 2);
      index += 2;
    } else {
      if (text[index] === '"') inString = !inString;
      filled += text[index];
      index += 1;
    }
  }

  return { filled, unresolved };
};

const assertNumbersSurvive = (json) => {
  for (const [token] of json.matchAll(STRING_OR_NUMBER)) {
    if (token.startsWith('"')) continue;
    const number = Number(token);
    const isInteger = !/[.eE]/.test(token);

    if (!Number.isFinite(number) || (isInteger && !Number.isSafeInteger(number))) {
      throw new Error(`The number ${token} is too large to send exactly. Put it in quotes if the tool accepts text.`);
    }
  }
};

/**
 * Turns the saved argument text into the object to send.
 * A quoted `{{variable}}` is escaped into its string; an unquoted one is inserted as written.
 */
const interpolateMcpArguments = (text, interpolate) => {
  if (!text?.trim()) return {};

  const { filled, unresolved } = fillPlaceholders(text, interpolate);

  let value;
  try {
    value = JSON.parse(filled);
  } catch (error) {
    if (unresolved) throw new Error(`${unresolved} has no value`);
    throw new Error(`Arguments are not valid JSON: ${error.message}`);
  }

  assertNumbersSurvive(filled);

  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Arguments must be a JSON object');
  }

  return value;
};

module.exports = interpolateMcpArguments;
