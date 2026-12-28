/**
 * @file ui.js
 * @description UI & Overlay Coordination Port.
 *
 * Decouples input adapters, modal overlays (Overview Map, Command/Theme Menu),
 * and mutually exclusive presenter tools (Laser Spotlight vs. Telestrator)
 * without DOM scraping or cross-adapter private state coupling.
 * Pure JavaScript ES module with zero DOM/CSS dependencies.
 */

/**
 * Creates a UI Coordinator Port instance.
 *
 * @param {{ onError?: (err: Error) => void }} [options={}]
 */
export function createUICoordinator(options = {}) {
  const onError = typeof options.onError === 'function' ? options.onError : null;
  const overlays = new Map(); // id -> { id, exclusive, suspendDeckInput }
  const overlayOrder = []; // stack order (most recent last)
  const tools = new Map(); // toolId -> { active, exclusiveGroup }
  const flags = new Map(); // arbitrary UI flags (e.g., hudVisible, orbVisible)
  const subscribers = new Set();

  function buildSnapshot(eventType = 'update', detail = {}) {
    const activeOverlay = overlayOrder.length > 0 ? overlayOrder[overlayOrder.length - 1] : null;
    const isInputSuspended = overlayOrder.some((id) => overlays.get(id)?.suspendDeckInput !== false);

    const activeTools = {};
    for (const [id, entry] of tools.entries()) {
      activeTools[id] = Boolean(entry.active);
    }

    const flagRecord = {};
    for (const [k, v] of flags.entries()) {
      flagRecord[k] = v;
    }

    return Object.freeze({
      type: eventType,
      detail: Object.freeze({ ...detail }),
      activeOverlay,
      openOverlays: Object.freeze([...overlayOrder]),
      isInputSuspended,
      activeTools: Object.freeze(activeTools),
      flags: Object.freeze(flagRecord)
    });
  }

  function normalizeId(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function notify(eventType, detail) {
    const snapshot = buildSnapshot(eventType, detail);
    for (const listener of [...subscribers]) {
      if (!subscribers.has(listener)) continue;
      try {
        listener(snapshot);
      } catch (err) {
        if (onError) {
          try {
            onError(err);
          } catch {
            // Isolate failing error handler
          }
        }
      }
    }
    return snapshot;
  }

  /**
   * Opens an overlay by ID. By default (`exclusive: true`), closes any other
   * exclusive overlays (e.g., opening Menu closes Overview Map and vice versa).
   */
  function openOverlay(id, opts = {}) {
    if (typeof id !== 'string' || !id.trim()) {
      throw new TypeError('Overlay id must be a non-empty string.');
    }
    const key = id.trim();
    const exclusive = opts.exclusive !== false;
    const suspendDeckInput = opts.suspendDeckInput !== false;

    if (exclusive) {
      for (let i = overlayOrder.length - 1; i >= 0; i--) {
        const existingId = overlayOrder[i];
        if (existingId !== key && overlays.get(existingId)?.exclusive !== false) {
          overlayOrder.splice(i, 1);
          overlays.delete(existingId);
        }
      }
    }

    const existingIdx = overlayOrder.indexOf(key);
    if (existingIdx !== -1) {
      overlayOrder.splice(existingIdx, 1);
    }
    overlays.set(key, { id: key, exclusive, suspendDeckInput });
    overlayOrder.push(key);

    return notify('overlay:open', { id: key });
  }

  function closeOverlay(id) {
    const key = normalizeId(id);
    if (!key) return false;
    const idx = overlayOrder.indexOf(key);
    if (idx === -1) return false;
    overlayOrder.splice(idx, 1);
    overlays.delete(key);
    notify('overlay:close', { id: key });
    return true;
  }

  function closeTopOverlay() {
    if (overlayOrder.length === 0) return null;
    const top = overlayOrder[overlayOrder.length - 1];
    closeOverlay(top);
    return top;
  }

  function toggleOverlay(id, opts = {}) {
    const key = normalizeId(id);
    if (!key) {
      throw new TypeError('Overlay id must be a non-empty string.');
    }
    if (overlayOrder.includes(key)) {
      closeOverlay(key);
      return false;
    }
    openOverlay(key, opts);
    return true;
  }

  function isOverlayOpen(id) {
    if (id === undefined) {
      return overlayOrder.length > 0;
    }
    const key = normalizeId(id);
    return key ? overlayOrder.includes(key) : false;
  }

  function getActiveOverlay() {
    return overlayOrder.length > 0 ? overlayOrder[overlayOrder.length - 1] : null;
  }

  function isInputSuspended() {
    return overlayOrder.some((id) => overlays.get(id)?.suspendDeckInput !== false);
  }

  /**
   * Activates or deactivates a presenter tool. When `exclusiveGroup` is set and
   * `active === true`, all other tools in the same group are automatically deactivated.
   */
  function setToolActive(toolId, active, opts = {}) {
    if (typeof toolId !== 'string' || !toolId.trim()) {
      throw new TypeError('Tool id must be a non-empty string.');
    }
    const key = toolId.trim();
    const nextActive = Boolean(active);
    const prev = tools.get(key);
    const exclusiveGroup = opts.exclusiveGroup !== undefined
      ? opts.exclusiveGroup
      : (prev?.exclusiveGroup ?? null);

    if (nextActive && exclusiveGroup) {
      for (const [otherId, entry] of tools.entries()) {
        if (otherId !== key && entry.exclusiveGroup === exclusiveGroup && entry.active) {
          tools.set(otherId, { ...entry, active: false });
        }
      }
    }

    tools.set(key, { active: nextActive, exclusiveGroup });
    return notify('tool:change', { id: key, active: nextActive, exclusiveGroup });
  }

  function isToolActive(toolId) {
    const key = normalizeId(toolId);
    return key ? Boolean(tools.get(key)?.active) : false;
  }

  function toggleTool(toolId, opts = {}) {
    const key = normalizeId(toolId);
    if (!key) {
      throw new TypeError('Tool id must be a non-empty string.');
    }
    const next = !isToolActive(key);
    setToolActive(key, next, opts);
    return next;
  }

  function hasActiveTool(exclusiveGroup) {
    const groupFilter = typeof exclusiveGroup === 'string' && exclusiveGroup.trim()
      ? exclusiveGroup.trim()
      : null;
    for (const entry of tools.values()) {
      if (!entry.active) continue;
      if (groupFilter && entry.exclusiveGroup !== groupFilter) continue;
      return true;
    }
    return false;
  }

  function deactivateAllTools(exclusiveGroup) {
    const groupFilter = typeof exclusiveGroup === 'string' && exclusiveGroup.trim()
      ? exclusiveGroup.trim()
      : null;
    const deactivated = [];
    for (const [id, entry] of tools.entries()) {
      if (!entry.active) continue;
      if (groupFilter && entry.exclusiveGroup !== groupFilter) continue;
      tools.set(id, { ...entry, active: false });
      deactivated.push(id);
    }
    if (deactivated.length > 0) {
      notify('tool:clear', { deactivated: Object.freeze([...deactivated]), exclusiveGroup: groupFilter });
    }
    return deactivated;
  }

  function setFlag(key, value) {
    const cleanKey = normalizeId(key);
    if (!cleanKey) {
      throw new TypeError('Flag key must be a non-empty string.');
    }
    flags.set(cleanKey, value);
    return notify('flag:change', { key: cleanKey, value });
  }

  function getFlag(key, fallback = undefined) {
    const cleanKey = normalizeId(key);
    return cleanKey && flags.has(cleanKey) ? flags.get(cleanKey) : fallback;
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('UI coordinator subscriber must be a function.');
    }
    subscribers.add(listener);
    const unsubscribe = () => subscribers.delete(listener);
    try {
      listener(buildSnapshot('hydrate'));
    } catch (err) {
      unsubscribe();
      throw err;
    }
    return unsubscribe;
  }

  return Object.freeze({
    openOverlay,
    closeOverlay,
    closeTopOverlay,
    toggleOverlay,
    isOverlayOpen,
    getActiveOverlay,
    isInputSuspended,
    setToolActive,
    isToolActive,
    toggleTool,
    hasActiveTool,
    deactivateAllTools,
    setFlag,
    getFlag,
    subscribe,
    getSnapshot: () => buildSnapshot('read')
  });
}
