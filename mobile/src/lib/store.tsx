import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, Status } from './api';

type Store = { status: Status | null; error: string | null; refresh: () => Promise<void> };
const Ctx = createContext<Store>({ status: null, error: null, refresh: async () => {} });

export function StoreProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setStatus(await api<Status>('/api/status'));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return <Ctx.Provider value={{ status, error, refresh }}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);
