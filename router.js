// Hash router: "#/train/five-tone?level=easy" -> route "/train/:id" with
// params {id: "five-tone", level: "easy"}. A screen module exports
// mount(el, params, ctx) and may return a cleanup function.

function compile(path) {
  const keys = [];
  const re = new RegExp(`^${path.replace(/:([a-zA-Z]+)/g, (_, k) => {
    keys.push(k);
    return '([^/]+)';
  })}$`);
  return { re, keys };
}

export function parseHash(hash) {
  const raw = (hash || '').replace(/^#/, '') || '/';
  const [path, query = ''] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(query));
  return { path: path || '/', params };
}

export function createRouter(routes, { fallback = '/today', guard, onRoute } = {}) {
  const table = routes.map((r) => ({ ...r, ...compile(r.path) }));
  let current = null;
  let token = 0;

  function match(path) {
    for (const r of table) {
      const m = r.re.exec(path);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { route: r, params };
      }
    }
    return null;
  }

  async function resolve() {
    const { path, params: query } = parseHash(location.hash);
    const redirect = guard ? guard(path) : null;
    if (redirect && redirect !== path) {
      location.replace(`#${redirect}`);
      return;
    }
    const found = match(path);
    if (!found) {
      location.replace(`#${fallback}`);
      return;
    }
    const my = ++token;
    if (current && current.cleanup) {
      try { current.cleanup(); } catch (e) { console.error(e); }
    }
    current = null;
    const mod = await found.route.load();
    if (my !== token) return;
    current = { route: found.route, path };
    current.cleanup = await onRoute(found.route, { ...query, ...found.params }, mod, path);
  }

  window.addEventListener('hashchange', resolve);
  return {
    start: resolve,
    navigate(path, { replace = false } = {}) {
      const target = `#${path}`;
      if (location.hash === target) resolve();
      else if (replace) location.replace(target);
      else location.hash = target;
    },
    get current() { return current; },
  };
}
