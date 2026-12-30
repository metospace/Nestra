import { useEffect, useRef, useState } from 'react';
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { File, Folder, Plus, X } from 'lucide-react';
import { iconSrc, loadPersistedState, openEntry, pickFile, pickFolder, resolveIconPairs } from '@/lib/tauri';
import type { PersistedState } from '@/types';
import type { ShelfEdit } from '@/desktop/useTopShelfHost';
import './topShelf.css';

export default function TopShelf() {
  const [paths, setPaths] = useState<string[]>([]);
  const [icons, setIcons] = useState<Record<string, string | null>>({});
  const [clock, setClock] = useState(new Date());
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState(0);
  const timeout = useRef<number | undefined>(undefined);
  const [choosing, setChoosing] = useState(false);
  const pickerActive = useRef(false);
  async function choosePath(folder: boolean) {
    if (pickerActive.current) return;
    pickerActive.current = true;
    setChoosing(false);
    try {
      const path = await (folder ? pickFolder() : pickFile());
      if (path) edit({ add: [path] });
    } catch {
      report('无法选择，请重试');
    } finally {
      pickerActive.current = false;
    }
  }
  function report(text: string) {
    setNotice(text); clearTimeout(timeout.current);
    timeout.current = window.setTimeout(() => setNotice(''), 1500);
  }
  function edit(payload: ShelfEdit) { void emitTo('desktop', 'nestra://shelf-edit', payload).catch(() => report('添加失败')); }
  useEffect(() => {
    let live = true, revision = 0;
    async function refresh() {
      const run = ++revision;
      const disk = await loadPersistedState<PersistedState>();
      if (live && run === revision) setPaths(disk?.topShelfPaths ?? []);
    }
    void refresh().catch(() => report('读取失败'));
    const tick = window.setInterval(() => setClock(new Date()), 30000);
    const listeners = [
      listen('nestra://shelf-open', () => { setChoosing(false); setOpening(n => n+1); setClock(new Date()); }),
      listen('nestra://state-changed', () => { void refresh().catch(() => {}); }),
      listen<{ paths: string[]; full: boolean }>('nestra://shelf-updated', ({ payload }) => {
        ++revision; setPaths(payload.paths); if (payload.full) report('已放满 4 个');
      }),
      getCurrentWebview().onDragDropEvent(({payload}) => { if (payload.type === 'drop') edit({ add: payload.paths }); }),
    ];
    return () => { live = false; clearTimeout(timeout.current); clearInterval(tick); for (const task of listeners) void task.then(stop => stop()).catch(() => {}); };
  }, []);
  useEffect(() => {
    let live = true;
    if (paths.length) void resolveIconPairs(paths.map(path => [path, path])).then(result => { if (live) setIcons(result); }).catch(() => {});
    return () => { live = false; };
  }, [paths]);
  return <main key={opening} className="top-shelf" aria-label="顶部收纳栏">
    <time>{clock.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})}</time>
    {choosing ? <div className="notch-choices" role="group" aria-label="添加到顶部收纳栏">
      <button type="button" onClick={() => void choosePath(false)}><File size={13}/>文件</button>
      <button type="button" onClick={() => void choosePath(true)}><Folder size={13}/>文件夹</button>
      <button type="button" aria-label="取消添加" onClick={() => setChoosing(false)}><X size={13}/></button>
    </div> : Array.from({length:4}, (_,i) => {
      const path = paths[i];
      if (!path) return <button type="button" className="notch-empty" key={i} aria-label={`添加文件或文件夹，空位 ${i+1}`} title="点击选择或拖入文件、文件夹" onClick={() => setChoosing(true)}><Plus size={12}/></button>;
      const name = path.split(/[\\/]/).filter(Boolean).at(-1) || path;
      const icon = iconSrc(icons[path] ?? null);
      return <button key={path} type="button" title={name + ' · 单击打开，右键移除引用'} aria-label={name}
        onClick={() => void openEntry(path,'filesystem',true).catch(() => report('打开失败'))}
        onContextMenu={event => { event.preventDefault(); edit({remove:path}); }}>
        {icon ? <img src={icon} alt=""/> : <File size={15}/>}
      </button>;
    })}
    {notice && <span className="notch-notice" role="status">{notice}</span>}
  </main>;
}
