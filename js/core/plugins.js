/**
 * Plugin host.
 *
 * A plugin is a normal ES module with a default export:
 *   export default function (api) {
 *     api.effect({ ... , fragment: `vec3 dk_my_effect(vec3 c, vec2 uv) { ... }` });
 *     api.command({ id, name, run(app) {} });
 *   }
 *
 * Effects are compiled into the same WebGL fragment shader as the built-in
 * pipeline. Only install plugin files you trust: they run with page privileges.
 */

import { safeId } from './gl.js';

export class PluginHost {
  constructor() {
    this.plugins = [];
    this.effects = [];
    this.commands = [];
    this.errors = [];
  }

  _api(meta, source = 'builtin') {
    const api = {
      meta: { ...meta, source },
      effect: (definition) => {
        if (!definition || !definition.id) throw new Error('effect 缺少 id');
        if (!definition.fragment || !definition.fragment.includes(`dk_${safeId(definition.id)}`)) {
          throw new Error(`effect ${definition.id} 的 fragment 必须定义 dk_${safeId(definition.id)}`);
        }
        const existing = this.effects.find((e) => e.id === definition.id);
        if (existing) throw new Error(`effect id 重复：${definition.id}`);
        const effect = {
          id: definition.id,
          name: definition.name || definition.id,
          description: definition.description || '',
          author: definition.author || meta.author || 'anonymous',
          version: definition.version || meta.version || '0.1.0',
          controls: definition.controls || [],
          fragment: definition.fragment,
          source,
          sourceName: meta.name || 'plugin',
          enabledByDefault: !!definition.enabledByDefault,
        };
        this.effects.push(effect);
        return effect;
      },
      command: (definition) => {
        if (!definition || !definition.id || !definition.name) return;
        if (this.commands.some((c) => c.id === definition.id)) return;
        this.commands.push({
          id: definition.id,
          name: definition.name,
          hint: definition.hint || '插件命令',
          shortcut: definition.shortcut || '',
          run: definition.run,
          source,
          sourceName: meta.name || 'plugin',
        });
      },
      log: (...args) => console.info(`[plugin:${meta.name || meta.id}]`, ...args),
    };
    return api;
  }

  async loadBuiltins(list = ['halftone.js', 'dust.js', 'frame.js']) {
    for (const file of list) {
      try {
        const mod = await import(`../../plugins/${file}`);
        const meta = {
          id: file.replace(/\.js$/, ''),
          name: file.replace(/\.js$/, ''),
          version: '1.0.0',
          author: 'Dreikanter',
          source: 'builtin',
        };
        await mod.default(this._api(meta));
        this.plugins.push({ id: file, name: file, enabled: true, source: 'builtin' });
      } catch (err) {
        this.errors.push({ file, message: err.message });
        console.warn('plugin failed', file, err);
      }
    }
  }

  async installCode(code, fallbackName = '未命名插件') {
    const blob = new Blob([code], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    const meta = {
      id: `user-${Date.now().toString(36)}`,
      name: fallbackName,
      version: '0.1.0',
      author: 'local',
      source: 'user',
    };
    const before = this.effects.length;
    try {
      const mod = await import(url);
      if (typeof mod.default !== 'function') throw new Error('插件必须 default export 一个函数');
      await mod.default(this._api(meta, 'user'));
      const effects = this.effects.slice(before);
      if (!effects.length) throw new Error('插件没有注册任何 effect');
      const plugin = {
        id: meta.id,
        name: effects[0].name || fallbackName,
        source: 'user',
        code,
        effects: effects.map((e) => e.id),
        enabled: true,
      };
      this.plugins.push(plugin);
      return plugin;
    } catch (err) {
      this.errors.push({ file: fallbackName, message: err.message });
      throw err;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
  }

  async loadStoredCode(plugin) {
    if (!plugin?.code) return;
    try {
      const blob = new Blob([plugin.code], { type: 'text/javascript' });
      const url = URL.createObjectURL(blob);
      const meta = {
        id: plugin.id,
        name: plugin.name,
        version: '0.1.0',
        author: 'local',
        source: 'user',
      };
      const before = this.effects.length;
      const mod = await import(url);
      await mod.default(this._api(meta, 'user'));
      plugin.effects = this.effects.slice(before).map((e) => e.id);
      this.plugins.push(plugin);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (err) {
      this.errors.push({ file: plugin.name, message: err.message });
    }
  }

  effectById(id) {
    return this.effects.find((e) => e.id === id) || null;
  }

  defaults() {
    const out = {};
    for (const effect of this.effects) {
      const values = {};
      for (const control of effect.controls) values[control.key] = control.default ?? 0;
      out[effect.id] = { enabled: effect.enabledByDefault, values };
    }
    return out;
  }

  hydrate(edit) {
    if (!edit.plugins) edit.plugins = {};
    const defaults = this.defaults();
    for (const [id, state] of Object.entries(defaults)) {
      if (!edit.plugins[id]) edit.plugins[id] = state;
      else {
        edit.plugins[id].enabled = !!edit.plugins[id].enabled;
        edit.plugins[id].values = { ...state.values, ...(edit.plugins[id].values || {}) };
      }
    }
    return edit;
  }

  removeEffect(id) {
    this.effects = this.effects.filter((e) => e.id !== id);
    this.commands = this.commands.filter((c) => !c.id.includes(id));
  }
}
