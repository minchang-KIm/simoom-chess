/** localStorage with a prefix; every call tolerates private mode and quota errors. */
const P = 'simoom.';
export const store = {
  get<T>(key: string): T | null {
    try {
      const v = localStorage.getItem(P + key);
      return v === null ? null : (JSON.parse(v) as T);
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): boolean {
    try {
      localStorage.setItem(P + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  del(key: string) {
    try {
      localStorage.removeItem(P + key);
    } catch {
      /* ignore */
    }
  },
  clear() {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(P)) localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

/**
 * A record that belongs to this tab first. It is written to the tab's own storage and to the shared one, and read
 * from the tab's own copy when there is one: after a reload the tab gets back what it wrote, even when another tab
 * of this browser has written its own record since. A new tab falls back to the shared copy.
 */
export const tabStore = {
  /** True when this tab itself wrote the record (it survived a reload of the tab). */
  own(key: string): boolean {
    try {
      return sessionStorage.getItem(P + key) !== null;
    } catch {
      return false;
    }
  },
  get<T>(key: string): T | null {
    try {
      const v = sessionStorage.getItem(P + key);
      if (v !== null) return JSON.parse(v) as T;
    } catch {
      /* fall back to the shared copy */
    }
    return store.get<T>(key);
  },
  set(key: string, value: unknown): boolean {
    try {
      sessionStorage.setItem(P + key, JSON.stringify(value));
    } catch {
      /* the shared copy still gets written */
    }
    return store.set(key, value);
  },
  del(key: string) {
    try {
      sessionStorage.removeItem(P + key);
    } catch {
      /* ignore */
    }
    store.del(key);
  },
};
