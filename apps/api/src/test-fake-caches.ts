// The Workers Cache API in memory, for tests: named stores that hold a copy of each response by its address.
export function fakeCaches(): Pick<CacheStorage, 'open'> {
  const stores = new Map<string, Map<string, Response>>();
  return {
    open(name) {
      const held = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, held);
      const store = {
        match: (address: string) => Promise.resolve(held.get(address)?.clone()),
        put: async (address: string, response: Response) => void held.set(address, response),
      };
      return Promise.resolve(store as unknown as Cache);
    },
  };
}
