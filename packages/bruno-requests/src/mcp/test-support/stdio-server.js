// A minimal stdio MCP server run by the McpClient tests. Flags:
//   --exit-on-call      exit with code 3 when a tool is called
//   --noise             write a non-JSON line to stdout before anything else
//   --print-env NAME    write that environment variable to stderr
//   --echo-args         write the arguments after the flags to stderr
const readline = require('node:readline');
const { handleMessage } = require('./legacy-server');

const flags = process.argv.slice(2);
const envFlag = flags.indexOf('--print-env');

if (flags.includes('--noise')) process.stdout.write('starting server...\n');
if (envFlag !== -1) process.stderr.write(`env=[${process.env[flags[envFlag + 1]] || ''}]\n`);
if (flags.includes('--echo-args')) process.stderr.write(`args=${JSON.stringify(flags)}\n`);
process.stderr.write(`pid=${process.pid}\n`);

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line);
  if (flags.includes('--exit-on-call') && message.method === 'tools/call') {
    process.exit(3);
  }
  const reply = handleMessage(message);
  if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
});
