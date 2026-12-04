/**
 * Flattens SDK, network and process errors into a plain object that survives IPC.
 * @returns {{ message: string, code?: string|number, status?: number, data?: unknown, exitCode?: number, stderr?: string }}
 */
export const toMcpError = (error) => {
  // Not `instanceof Error`: errors raised by child processes can come from another JavaScript realm.
  const isError = Object.prototype.toString.call(error) === '[object Error]';
  if (!isError && typeof error?.message === 'string') return error;

  const details = {
    message: error?.message || String(error),
    code: error?.code,
    status: error?.data?.status,
    data: error?.data?.text ?? error?.data,
    exitCode: error?.exitCode,
    stderr: error?.stderr
  };

  return Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined && value !== null));
};
