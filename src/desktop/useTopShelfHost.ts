import { useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emitTo, listen } from '@tauri-apps/api/event';
import { isExitFrozen, mutateStore, showStatus, store } from '@/stores/state';

export type ShelfEdit = { add: string[] } | { remove: string };
export function useTopShelfHost(ready: boolean, enabled: boolean, displayKey: string) {
  const pending = useRef(Promise.resolve());
  useEffect(() => {
    if (!ready) return;
    pending.current = pending.current.then(() => invoke<void>('sync_top_shelf', { enabled }))
      .catch(error => showStatus('顶部收纳栏设置失败：' + error));
  }, [ready, enabled, displayKey]);

  useEffect(() => {
    const stop = listen<ShelfEdit>('nestra://shelf-edit', async ({ payload }) => {
      if (!store.topShelfEnabled || store.paused || isExitFrozen() || store.persistenceBlocked) return;
      let full = false;
      mutateStore(draft => {
        if ('remove' in payload) {
          draft.topShelfPaths = draft.topShelfPaths.filter(path => path !== payload.remove);
          return;
        }
        const paths = [...draft.topShelfPaths];
        for (const path of payload.add) {
          if (!/^(?:[a-z]:[\\/]|\\\\)/i.test(path) || paths.some(item => item.toLowerCase() === path.toLowerCase())) continue;
          if (paths.length === 4) { full = true; break; }
          paths.push(path);
        }
        draft.topShelfPaths = paths;
      });
      await emitTo('top-shelf', 'nestra://shelf-updated', { paths: store.topShelfPaths, full });
    });
    return () => { void stop.then(unlisten => unlisten()).catch(() => {}); };
  }, []);
}
