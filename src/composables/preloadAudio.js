function unload(element) {
  element.removeAttribute('src');
  element.load();
}

export function preloadAudio(sources, createAudio = () => new Audio(), timeout = 15000) {
  const pending = new Set(sources);
  const prepared = new Map();
  let current = null, paused = false, disposed = false;

  function requeueFront(source) {
    if (!source || prepared.has(source)) return;
    const rest = [...pending].filter(item => item !== source);
    pending.clear();
    pending.add(source);
    for (const item of rest) pending.add(item);
  }

  function next() {
    if (paused || disposed || current) return;
    const source = pending.values().next().value;
    if (!source) return;
    pending.delete(source);
    const element = createAudio();
    prepared.set(source, element);
    let hasMetadata = false;
    const timer = setTimeout(() => finish(hasMetadata), timeout);
    function finish(keep, { requeue = false, advance = true } = {}) {
      clearTimeout(timer);
      element.removeEventListener('suspend', suspend);
      element.removeEventListener('loadedmetadata', loaded);
      element.removeEventListener('error', fail);
      if (current?.source === source) current = null;
      if (!keep && prepared.delete(source)) {
        unload(element);
        if (requeue && !disposed) requeueFront(source);
      }
      if (advance && !paused && !disposed) next();
    }
    const loaded = () => { hasMetadata = true; };
    const suspend = () => finish(true);
    const fail = () => finish(false);
    current = { source, finish };
    element.addEventListener('loadedmetadata', loaded);
    element.addEventListener('suspend', suspend);
    element.addEventListener('error', fail);
    element.preload = 'metadata';
    element.src = source;
  }

  function pause() {
    paused = true;
    current?.finish(false, { requeue: true, advance: false });
  }

  function resume() {
    if (disposed || !paused) return;
    paused = false;
    next();
  }

  next();
  return {
    pause,
    resume,
    take(source, { pause: shouldPause = false } = {}) {
      if (shouldPause) paused = true;
      pending.delete(source);
      const element = prepared.get(source);
      prepared.delete(source);
      if (current?.source === source) current.finish(true, { advance: !shouldPause });
      else if (shouldPause) current?.finish(false, { requeue: true, advance: false });
      return element;
    },
    dispose() {
      disposed = true;
      paused = true;
      pending.clear();
      current?.finish(false, { advance: false });
      for (const element of prepared.values()) unload(element);
      prepared.clear();
    },
  };
}
