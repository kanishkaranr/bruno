const path = require('node:path');
const Store = require('electron-store');

// The variables MCP servers have named, by collection. Kept on disk: a saved call can hold one long
// after the server stopped listing it.
class McpServerVariableStore {
  constructor() {
    this.store = new Store({ name: 'mcp-server-variables', clearInvalidConfig: true });
  }

  get(collectionPath) {
    return new Set(this.#all()[path.resolve(collectionPath)]);
  }

  add(collectionPath, variables) {
    const known = this.get(collectionPath);
    if (variables.every((variable) => known.has(variable))) return;
    this.store.set('variables', { ...this.#all(), [path.resolve(collectionPath)]: [...new Set([...known, ...variables])] });
  }

  #all() {
    return this.store.get('variables', {});
  }
}

module.exports = { McpServerVariableStore };
