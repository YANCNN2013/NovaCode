import { debounce } from './utils.js';

export function createFiles(ctx) {
  const api = window.nova;
  let cache = null;
  let cacheRoot = null;
  let inflight = null;

  async function getFileIndex(force = false) {
    const root = ctx.state.workspace?.path;
    if (!root) return [];
    if (!force && cache && cacheRoot === root) return cache;
    if (!force && inflight) return inflight;
    const promise = api.fs.listFiles(root, ctx.state.settings.explorerExclude).then((list) => {
      if (ctx.state.workspace?.path === root) {
        cache = list;
        cacheRoot = root;
      }
      if (inflight === promise) inflight = null;
      return list;
    }).catch((err) => {
      if (inflight === promise) inflight = null;
      throw err;
    });
    inflight = promise;
    return promise;
  }

  function invalidate() {
    cache = null;
    cacheRoot = null;
  }

  ctx.bus.on('workspace:changed', invalidate);
  ctx.bus.on('files:invalidate', invalidate);
  ctx.bus.on('fs:changed', debounce(() => invalidate(), 250));

  return { getFileIndex, invalidate };
}