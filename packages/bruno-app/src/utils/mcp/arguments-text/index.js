// Tool arguments are stored as JSON text in which a {{variable}} may be unquoted, so that the
// variable can supply a number, boolean or object. These helpers read and write that text.

const SENTINEL = '\u0000mcp-variable:';
const VARIABLE_AT_START = /^\{\{[^{}"]+\}\}/;
const NUMBER_AT_START = /^-?\d+(\.\d+)?([eE][+-]?\d+)?/;

export class Placeholder {
  constructor(raw) {
    this.raw = raw;
  }
}

// Replaces unquoted variables with strings JSON.parse accepts.
const swapVariables = (text) => {
  const variables = [];
  let output = '';
  let inString = false;
  let i = 0;

  while (i < text.length) {
    const char = text[i];

    if (inString) {
      const length = char === '\\' ? 2 : 1;
      output += text.slice(i, i + length);
      inString = char !== '"';
      i += length;
      continue;
    }

    const rest = text.slice(i);
    const variable = char === '{' && rest.match(VARIABLE_AT_START);
    if (variable) {
      output += JSON.stringify(`${SENTINEL}${variables.length}`);
      variables.push(variable[0]);
      i += variable[0].length;
      continue;
    }

    const number = rest.match(NUMBER_AT_START);
    if (number) {
      const isInteger = !number[1] && !number[2];
      if (isInteger && !Number.isSafeInteger(Number(number[0]))) {
        return { error: `${number[0]} is too large to send exactly. Put it in quotes to send it as text.` };
      }
      output += number[0];
      i += number[0].length;
      continue;
    }

    inString = char === '"';
    output += char;
    i++;
  }

  return { output, variables };
};

export const parseArguments = (text) => {
  if (!text?.trim()) return { ok: true, value: {} };

  const { output, variables, error } = swapVariables(text);
  if (error) return { ok: false, reason: error };

  let hasVariableName = false;
  try {
    const value = JSON.parse(output, (key, entry) => {
      if (key.startsWith(SENTINEL)) hasVariableName = true;
      return typeof entry === 'string' && entry.startsWith(SENTINEL)
        ? new Placeholder(variables[Number(entry.slice(SENTINEL.length))])
        : entry;
    });
    return hasVariableName
      ? { ok: false, reason: 'A variable used as a property name must be quoted' }
      : { ok: true, value };
  } catch (parseError) {
    return { ok: false, reason: parseError.message };
  }
};

export const serializeArguments = (value) => {
  const variables = [];
  const text = JSON.stringify(
    value,
    (key, entry) => {
      if (!(entry instanceof Placeholder)) return entry;
      variables.push(entry.raw);
      return `${SENTINEL}${variables.length - 1}`;
    },
    2
  );
  const written = new RegExp(`${JSON.stringify(SENTINEL).slice(0, -1).replace(/\\/g, '\\\\')}(\\d+)"`, 'g');

  return (text ?? '').replace(written, (_, index) => variables[Number(index)]);
};
