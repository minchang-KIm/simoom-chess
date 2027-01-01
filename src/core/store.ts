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
