const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_PATHEXT = '.COM;.EXE;.BAT;.CMD';

const isExecutableFile = (file) => {
  try {
    if (!fs.statSync(file).isFile()) return false;
    fs.accessSync(file, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

/**
 * The file a command runs. A name is only looked up in the absolute entries of PATH, so a collection
 * cannot replace a program with a file of the same name in its folder, as Windows would otherwise allow.
 * A command written as a path is relative to the working directory.
 */
const resolveCommand = (command, { cwd, env = {}, platform = process.platform, isExecutable = isExecutableFile }) => {
  const isWindows = platform === 'win32';
  const paths = isWindows ? path.win32 : path.posix;
  // Windows ignores the case of variable names, and the server's own values come before Bruno's.
  const read = (name) => {
    const find = (values) => Object.entries(values).find(([key]) => (isWindows ? key.toUpperCase() : key) === name)?.[1];
    return find(env) ?? find(process.env);
  };

  const isPath = command.includes('/') || (isWindows && command.includes('\\'));
  const bases = isPath
    ? [paths.resolve(cwd, command)]
    : (read('PATH') || '')
        .split(paths.delimiter)
        .map((entry) => entry.replace(/^"(.*)"$/, '$1'))
        .filter((entry) => paths.isAbsolute(entry))
        .map((entry) => paths.join(entry, command));

  // Windows runs a name without an extension by trying the ones in PATHEXT.
  const extensions = isWindows
    ? [...(paths.extname(command) ? [''] : []), ...(read('PATHEXT') || DEFAULT_PATHEXT).split(';').filter(Boolean)]
    : [''];

  const found = bases.flatMap((base) => extensions.map((extension) => `${base}${extension}`)).find(isExecutable);
  if (!found) {
    throw new Error(`Command not found: ${command}. To run a program in the working directory, start it with ./`);
  }
  return found;
};

module.exports = resolveCommand;
