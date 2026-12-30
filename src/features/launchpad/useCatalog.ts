import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { iconSrc, resolveIconPairs, scanApplications } from '@/lib/tauri';
import type { DesktopEntry } from '@/types';
import type { AppTile } from './model';

export function useCatalog() {
  const [entries,setEntries] = useState<DesktopEntry[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState('');
  const [opening,setOpening] = useState(0);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let live = true, opened = false, pending = false;
    const refresh = () => {
      if (!live) return;
      opened = true;
      setOpening(n => n+1);
      if (pending) return;
      pending = true; setLoading(true); setError('');
      void scanApplications().then(list => { if (live) setEntries(list); })
        .catch(() => { if (live) setError('应用目录读取失败'); })
        .finally(() => { pending = false; if (live) setLoading(false); });
    };
    const stop = listen('nestra://launchpad-open', refresh);
    void stop.then(() => getCurrentWebviewWindow().isVisible()).then(visible => {
      if (visible && !opened) refresh();
    }).catch(() => { if (!opened) refresh(); });
    return () => { live = false; void stop.then(unlisten => unlisten()).catch(() => {}); };
  }, [retry]);
  return {entries, opening, loading, error, retry: () => setRetry(n => n+1)};
}

export function usePageIcons(page: AppTile[]) {
  const cache = useRef(new Map<string,string|null>());
  const busy = useRef(false);
  const mounted = useRef(true);
  const [revision, notify] = useState(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (busy.current) return;
    const entries = page.flatMap(tile => tile.app && !cache.current.has(tile.app.path) ? [tile.app] : []).slice(0,24);
    if (!entries.length) return;
    busy.current = true;
    void resolveIconPairs(entries.map(app => [app.path, app.target])).then(resolved => {
      for (const app of entries) cache.current.set(app.path, iconSrc(resolved[app.path] ?? null));
    }).catch(() => {
      for (const app of entries) cache.current.set(app.path,null);
    }).finally(() => { busy.current = false; if (mounted.current) notify(n => n+1); });
  }, [page, revision]);
  return {icons: cache.current, failed(path:string) { cache.current.set(path,null); notify(n => n+1); }};
}
