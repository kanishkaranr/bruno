const crypto = require('node:crypto');
const path = require('node:path');
const Store = require('electron-store');

/** Identifies what a stdio server would run, so that an approval covers exactly that. */
const hashStdioConfig = ({ command, args, cwd, env }) => {
  const entries = Object.entries(env).sort(([a], [b]) => (a < b ? -1 : 1));
  return crypto.createHash('sha256').update(JSON.stringify([command, args, cwd, entries])).digest('hex');
};

// Kept in Bruno's user data: a collection must not be able to approve itself.
class McpApprovalStore {
  constructor() {
    this.store = new Store({ name: 'mcp-approvals', clearInvalidConfig: true });
  }

  isApproved(collectionPath, hash) {
    return this.#approvals()[path.resolve(collectionPath)]?.includes(hash) ?? false;
  }

  approve(collectionPath, hash) {
    if (this.isApproved(collectionPath, hash)) return;
    const approvals = this.#approvals();
    const key = path.resolve(collectionPath);
    this.store.set('approvals', { ...approvals, [key]: [...(approvals[key] || []), hash] });
  }

  #approvals() {
    return this.store.get('approvals', {});
  }
}

module.exports = { hashStdioConfig, McpApprovalStore };
