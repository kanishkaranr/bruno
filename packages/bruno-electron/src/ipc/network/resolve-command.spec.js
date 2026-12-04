const path = require('node:path');
const resolveCommand = require('./resolve-command');

const onDisk = (...files) => (file) => files.includes(file);

describe('resolveCommand', () => {
  describe('on macOS and Linux', () => {
    const resolve = (command, files, env = { PATH: '/usr/local/bin:/usr/bin' }) =>
      resolveCommand(command, { cwd: '/work/clone', env, platform: 'linux', isExecutable: onDisk(...files) });

    it('takes a name from PATH, never from the working directory', () => {
      expect(resolve('npx', ['/work/clone/npx', '/usr/bin/npx'])).toBe('/usr/bin/npx');
    });

    it('ignores PATH entries that depend on the working directory', () => {
      const env = { PATH: '.::node_modules/.bin:/usr/bin' };

      expect(resolve('npx', ['/work/clone/npx', '/work/clone/node_modules/.bin/npx', '/usr/bin/npx'], env)).toBe('/usr/bin/npx');
    });

    it('resolves a path against the working directory', () => {
      expect(resolve('./run.sh', ['/work/clone/run.sh'])).toBe('/work/clone/run.sh');
      expect(resolve('/opt/server', ['/opt/server'])).toBe('/opt/server');
    });

    it('says when there is no such program on PATH', () => {
      expect(() => resolve('npx', ['/work/clone/npx'])).toThrow('Command not found: npx');
      expect(() => resolve('./npx', [])).toThrow('Command not found: ./npx');
    });
  });

  describe('on Windows', () => {
    const resolve = (command, files, env = { Path: 'C:\\node;"C:\\Program Files\\tools"', PATHEXT: '.EXE;.CMD' }) =>
      resolveCommand(command, { cwd: 'C:\\clone', env, platform: 'win32', isExecutable: onDisk(...files) });

    it('does not run a file of the same name in the working directory', () => {
      expect(resolve('npx', ['C:\\clone\\npx.CMD', 'C:\\node\\npx', 'C:\\node\\npx.CMD'])).toBe('C:\\node\\npx.CMD');
    });

    it('keeps an extension that was typed and reads quoted PATH entries', () => {
      expect(resolve('tool.exe', ['C:\\Program Files\\tools\\tool.exe'])).toBe('C:\\Program Files\\tools\\tool.exe');
    });

    it('resolves a path against the working directory', () => {
      expect(resolve('.\\run', ['C:\\clone\\run.CMD'])).toBe('C:\\clone\\run.CMD');
    });
  });

  it('checks the real file system by default', () => {
    const env = { PATH: path.dirname(process.execPath) };

    expect(resolveCommand(path.basename(process.execPath), { cwd: __dirname, env })).toBe(process.execPath);
    expect(() => resolveCommand('resolve-command.spec.js', { cwd: __dirname, env })).toThrow('Command not found');
  });
});
