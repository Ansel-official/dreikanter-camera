const DB_NAME = 'dreikanter-camera';
const DB_VERSION = 1;

function req(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB request failed'));
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export class Store {
  constructor() {
    this.db = null;
    this.available = true;
    this.memory = {
      docs: new Map(),
      luts: new Map(),
      presets: new Map(),
      plugins: new Map(),
      meta: new Map(),
    };
  }

  async open() {
    if (this.db) return this;
    if (!('indexedDB' in window)) {
      this.available = false;
      return this;
    }
    try {
      this.db = await new Promise((resolve, reject) => {
        const open = indexedDB.open(DB_NAME, DB_VERSION);
        open.onupgradeneeded = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('luts')) db.createObjectStore('luts', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('presets')) db.createObjectStore('presets', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('plugins')) db.createObjectStore('plugins', { keyPath: 'id' });
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        };
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
        open.onblocked = () => reject(new Error('IndexedDB blocked'));
      });
      return this;
    } catch {
      this.available = false;
      return this;
    }
  }

  _store(name, mode = 'readonly') {
    if (!this.db) throw new Error('Database is not open');
    return this.db.transaction(name, mode).objectStore(name);
  }

  async getMeta(key, fallback = null) {
    if (!this.db) return this.memory.meta.get(key) ?? fallback;
    try {
      const row = await req(this._store('meta').get(key));
      return row ? row.value : fallback;
    } catch {
      return this.memory.meta.get(key) ?? fallback;
    }
  }

  async setMeta(key, value) {
    this.memory.meta.set(key, value);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key, value });
      await txDone(tx);
    } catch {
      this.available = false;
    }
  }

  async putDoc(doc) {
    this.memory.docs.set(doc.id, doc);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('docs', 'readwrite');
      tx.objectStore('docs').put(doc);
      await txDone(tx);
    } catch {
      this.available = false;
    }
  }

  async getDoc(id) {
    if (!this.db) return this.memory.docs.get(id) || null;
    try {
      return (await req(this._store('docs').get(id))) || this.memory.docs.get(id) || null;
    } catch {
      return this.memory.docs.get(id) || null;
    }
  }

  async listDocs() {
    if (!this.db) return [...this.memory.docs.values()];
    try {
      const rows = await req(this._store('docs').getAll());
      for (const row of rows) this.memory.docs.set(row.id, row);
      return rows;
    } catch {
      return [...this.memory.docs.values()];
    }
  }

  async deleteDoc(id) {
    this.memory.docs.delete(id);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('docs', 'readwrite');
      tx.objectStore('docs').delete(id);
      await txDone(tx);
    } catch {
      /* noop */
    }
  }

  async putLut(meta) {
    this.memory.luts.set(meta.id, meta);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('luts', 'readwrite');
      tx.objectStore('luts').put(meta);
      await txDone(tx);
    } catch {
      this.available = false;
    }
  }

  async listLuts() {
    if (!this.db) return [...this.memory.luts.values()];
    try {
      const rows = await req(this._store('luts').getAll());
      for (const row of rows) this.memory.luts.set(row.id, row);
      return rows;
    } catch {
      return [...this.memory.luts.values()];
    }
  }

  async deleteLut(id) {
    this.memory.luts.delete(id);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('luts', 'readwrite');
      tx.objectStore('luts').delete(id);
      await txDone(tx);
    } catch {
      /* noop */
    }
  }

  async putPreset(preset) {
    this.memory.presets.set(preset.id, preset);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('presets', 'readwrite');
      tx.objectStore('presets').put(preset);
      await txDone(tx);
    } catch {
      this.available = false;
    }
  }

  async listPresets() {
    if (!this.db) return [...this.memory.presets.values()];
    try {
      const rows = await req(this._store('presets').getAll());
      for (const row of rows) this.memory.presets.set(row.id, row);
      return rows;
    } catch {
      return [...this.memory.presets.values()];
    }
  }

  async deletePreset(id) {
    this.memory.presets.delete(id);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('presets', 'readwrite');
      tx.objectStore('presets').delete(id);
      await txDone(tx);
    } catch {
      /* noop */
    }
  }

  async putPlugin(plugin) {
    this.memory.plugins.set(plugin.id, plugin);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('plugins', 'readwrite');
      tx.objectStore('plugins').put(plugin);
      await txDone(tx);
    } catch {
      this.available = false;
    }
  }

  async listPlugins() {
    if (!this.db) return [...this.memory.plugins.values()];
    try {
      const rows = await req(this._store('plugins').getAll());
      for (const row of rows) this.memory.plugins.set(row.id, row);
      return rows;
    } catch {
      return [...this.memory.plugins.values()];
    }
  }

  async deletePlugin(id) {
    this.memory.plugins.delete(id);
    if (!this.db) return;
    try {
      const tx = this.db.transaction('plugins', 'readwrite');
      tx.objectStore('plugins').delete(id);
      await txDone(tx);
    } catch {
      /* noop */
    }
  }
}
