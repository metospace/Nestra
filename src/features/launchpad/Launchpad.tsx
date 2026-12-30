import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from '@dnd-kit/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ArrowLeft, Maximize2, Minimize2, Pencil, Plus, Search, X } from 'lucide-react';
import { initialize, mutateStore, useNestra } from '@/stores/state';
import { launchEntry, revealEntry } from '@/lib/tauri';
import { CategoryEditor } from './CategoryEditor';
import { Tile, TileArt } from './Tile';
import { catalog, launchpadGrid, moveSelection, presets, systemFolder, tilesFor, type AppTile } from './model';
import { useCatalog, usePageIcons } from './useCatalog';
import { useLaunchpadAppearance } from './useAppearance';
import './launchpad.css';

export default function Launchpad() {
  const state = useNestra();
  const [scope,setScope] = useState('all'), [query,setQuery] = useState('');
  const [pageIndex,setPage] = useState(0), [selected,setSelected] = useState(-1);
  const [screen,setScreen] = useState(false), [dimensions,setDimensions] = useState([innerWidth,innerHeight] as const);
  const [editor,setEditor] = useState<{id?:string; seed?:string[]}|null>(null);
  const [notice,setNotice] = useState('');
  const [dragged, setDragged] = useState<AppTile | null>(null);
  const dots = useRef<HTMLDivElement>(null);
  const lastSwipe = useRef(-Infinity);
  const input = useRef<HTMLInputElement>(null), categoryBar = useRef<HTMLElement>(null);
  const openingApp = useRef(false), lastWheel = useRef(-Infinity), dragTimer = useRef<number|undefined>(undefined);
  const swipe = useRef<{x:number;y:number}|null>(null), dragEdge = useRef(0);
  const apps = useCatalog();
  const {root,wall,backdrop} = useLaunchpadAppearance(apps.opening, screen);
  const grid = launchpadGrid(dimensions[0],dimensions[1],screen);
  const categories = state.launchpadCategories;
  const custom = categories.find(c => c.id === scope);
  const writable = state.ready && !state.persistenceBlocked;
  const catalogTiles = useMemo(() => catalog(apps.entries), [apps.entries]);
  const tiles = useMemo(() => tilesFor(catalogTiles,scope,query,categories,state.launchpadOrders[scope] ?? []),
    [catalogTiles,scope,query,categories,state.launchpadOrders]);
  const pages = Math.ceil(tiles.length/grid.size);
  const page = Math.max(0, Math.min(pages-1,pageIndex));
  const shown = useMemo(() => tiles.slice(page * grid.size,(page+1)*grid.size),[tiles,page,grid.size]);
  const {icons,failed} = usePageIcons(shown);
  const sensors = useSensors(useSensor(PointerSensor, {activationConstraint:{delay:240,tolerance:7}}));
  function resetPage() { setPage(0); setSelected(-1); }
  function choose(id:string) { setScope(id); setQuery(''); resetPage(); input.current?.focus(); }
  function go(i:number) { setPage(Math.max(0,Math.min(pages-1,i))); setSelected(-1); }
  function hide() { void getCurrentWebviewWindow().hide().catch(() => setNotice('暂时无法关闭启动台')); }
  async function fullscreen() {
    try { const win = getCurrentWebviewWindow(); const next = !(await win.isFullscreen()); await win.setFullscreen(next); setScreen(next); }
    catch { setNotice('无法切换全屏'); }
  }
  async function open(tile:AppTile) {
    if (!tile.app) { choose(systemFolder); return; }
    if (openingApp.current) return;
    openingApp.current = true;
    try { await launchEntry(tile.app,true); hide(); }
    catch { setNotice('无法打开「' + tile.name + '」'); }
    finally { openingApp.current = false; }
  }
  useEffect(() => {
    void initialize().catch(() => setNotice('启动台设置读取失败'));
    const resize = () => setDimensions([innerWidth,innerHeight]);
    window.addEventListener('resize',resize);
    return () => { window.removeEventListener('resize',resize); clearTimeout(dragTimer.current); };
  }, []);
  useEffect(() => {
    setScope('all'); setQuery(''); resetPage(); setEditor(null); setNotice('');
    input.current?.focus();
    void getCurrentWebviewWindow().isFullscreen().then(setScreen).catch(() => {});
  }, [apps.opening]);
  useEffect(() => { categoryBar.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'}); }, [scope]);
  useEffect(() => { dots.current?.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest'}); }, [page]);
  useEffect(() => { if (scope.startsWith('custom:') && !custom) choose('all'); }, [scope,custom]);
  function onKey(e:KeyboardEvent) {
    if (editor || e.nativeEvent.isComposing || e.keyCode === 229 || (e.target as HTMLElement).closest('[role="menu"],[role="dialog"]')) return;
    if (e.key === 'Escape') { e.preventDefault(); if (scope === systemFolder) choose('all'); else hide(); return; }
    if (e.key === 'F11') { e.preventDefault(); void fullscreen(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('nav, .launchpad-actions, .launchpad-pages')) return;
    if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); go(page+(e.key==='PageDown'?1:-1)); return; }
    if (e.key === 'Enter' && e.target === input.current) {
      e.preventDefault(); const tile=tiles[selected >= page*grid.size && selected < (page+1)*grid.size ? selected : page*grid.size]; if (tile) void open(tile); return;
    }
    if (e.key.startsWith('Arrow')) {
      if (query && e.target===input.current && selected<0 && ['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const key=e.key, next=moveSelection(selected,page,Number(key==='ArrowRight')-Number(key==='ArrowLeft'),Number(key==='ArrowDown')-Number(key==='ArrowUp'),tiles.length,grid.cols,grid.rows);
      if (next>=0) { setSelected(next); setPage(Math.floor(next/grid.size)); input.current?.focus(); }
    }
  }
  function stopEdge() { clearTimeout(dragTimer.current); dragEdge.current=0; }
  function moveDrag(e:DragMoveEvent) {
    const r=e.active.rect.current.translated, bounds=root.current?.getBoundingClientRect();
    if (!r || !bounds) return;
    const center=r.left+r.width/2;
    const dir=center < bounds.left+48 && page>0 ? -1 : center > bounds.right-48 && page+1<pages ? 1 : 0;
    if (dir===dragEdge.current) return;
    stopEdge(); dragEdge.current=dir;
    if (dir) dragTimer.current=window.setTimeout(() => {go(page+dir);dragEdge.current=0;},480);
  }
  function endDrag() { stopEdge(); setDragged(null); }
  function reorder(e:DragEndEvent) {
    endDrag();
    if (!writable || query || !e.over || e.active.id===e.over.id) return;
    const ids=tiles.map(t=>t.id), from=ids.indexOf(String(e.active.id)), to=ids.indexOf(String(e.over.id));
    if (from<0 || to<0) return;
    ids.splice(to,0,...ids.splice(from,1));
    mutateStore(draft=>{draft.launchpadOrders[scope]=ids;});
  }
  function saveCategory(name:string, appIds:string[]) {
    if (!writable) return;
    const id=editor?.id ?? 'custom:'+crypto.randomUUID();
    mutateStore(draft=>{
      const group=draft.launchpadCategories.find(c=>c.id===id);
      if (group) {group.name=name; group.appIds=appIds;}
      else draft.launchpadCategories.push({id,name,appIds});
    });
    setEditor(null); choose(id);
  }
  const categoriesNav = [['all','所有'],...presets,...categories.map(c => [c.id,c.name] as const)];
  return <main className="launchpad" ref={root} aria-label="应用启动台" onKeyDown={onKey}
    style={{'--lp-cols':grid.cols,'--lp-rows':grid.rows,'--lp-icon':grid.icon+'px'} as CSSProperties}
    onWheel={e => {
      if (editor || (e.target as HTMLElement).closest('nav,[role="dialog"],[role="menu"]') || e.ctrlKey) return;
      const d=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
      if (Math.abs(d)<3) return;
      const now=performance.now(), gap=now-lastWheel.current; lastWheel.current=now;
      if (gap>135) go(page+Math.sign(d));
    }}>
    <div ref={wall} className="launchpad-wall" aria-hidden="true" style={{backgroundColor:backdrop.color,backgroundImage:backdrop.image || undefined}}/>
    <div className="launchpad-actions"><button title="切换全屏 (F11)" aria-label="切换全屏" onClick={() => void fullscreen()}>{screen?<Minimize2/>:<Maximize2/>}</button><button aria-label="关闭启动台" title="关闭 (Esc)" onClick={hide}><X/></button></div>
    <label className="launchpad-search" data-caption><Search size={15}/><input ref={input} value={query} aria-label="搜索应用" placeholder="搜索" autoFocus
      onChange={e=>{setQuery(e.target.value);resetPage();}}/>{query && <button aria-label="清空搜索" onClick={()=>{setQuery('');resetPage();input.current?.focus();}}><X size={14}/></button>}</label>
    <nav className="launchpad-categories" ref={categoryBar} aria-label="应用分类">
      {scope === systemFolder ? <button data-caption onClick={()=>choose('all')}><ArrowLeft size={15}/>系统应用</button> : categoriesNav.map(([id,name])=>
        <button data-caption key={id} aria-pressed={scope===id} onClick={()=>choose(id)}>{name}</button>)}
      {custom && <button className="launchpad-round" aria-label="编辑分类" disabled={!writable} onClick={()=>setEditor({id:custom.id})}><Pencil/></button>}
      <button className="launchpad-round" aria-label="新建分类" title="新建分类" disabled={!writable} onClick={()=>setEditor({})}><Plus/></button>
    </nav>
    <DndContext sensors={sensors} collisionDetection={pointerWithin}
      onDragStart={e => { swipe.current = null; setDragged(tiles.find(tile => tile.id === e.active.id) ?? null); }}
      onDragMove={moveDrag} onDragEnd={reorder} onDragCancel={endDrag}>
      <div className="launchpad-grid" aria-label="应用" onPointerDown={e=>{ if(e.pointerType==='touch') swipe.current={x:e.clientX,y:e.clientY}; }}
        onPointerUp={e => {
          const start = swipe.current; swipe.current = null;
          if (!start || Math.abs(e.clientX-start.x) <= 65 || Math.abs(e.clientY-start.y) >= 45) return;
          lastSwipe.current = performance.now();
          go(page + (e.clientX < start.x ? 1 : -1));
        }}
        onClickCapture={e => { if (e.detail && performance.now()-lastSwipe.current < 350) { e.preventDefault(); e.stopPropagation(); } }}
        onPointerCancel={()=>{swipe.current=null;}}>
        {shown.map((tile,index)=><Tile key={tile.id} tile={tile} icon={tile.app?icons.get(tile.app.path):null}
          selected={selected===page*grid.size+index} editing={writable && !query.trim()}
          open={()=>void open(tile)} reveal={()=>{if(tile.app) void revealEntry(tile.app.path).catch(()=>setNotice('无法打开所在位置'));}}
          editCategory={()=>setEditor({seed:[tile.id]})} imageFailed={()=>{if(tile.app) failed(tile.app.path);}}/>)}
      </div>
      <DragOverlay dropAnimation={null}>{dragged && <div className="launchpad-drag-preview" aria-hidden="true">
        <TileArt tile={dragged} icon={dragged.app ? icons.get(dragged.app.path) : null}/>
        <span className="launchpad-caption">{dragged.name}</span>
      </div>}</DragOverlay>
    </DndContext>
    {!shown.length && <div className="launchpad-empty" role="status">{apps.error ? <><span>{apps.error}</span><button onClick={apps.retry}>重试</button></>
      : apps.loading ? '正在读取应用…' : query ? '没有找到匹配的应用' : custom ? <button disabled={!writable} onClick={()=>setEditor({id:custom.id})}>为这个分类选择应用</button> : '这里还没有应用'}</div>}
    <div ref={dots} className="launchpad-pages" aria-label="分页">{pages>1 && Array.from({length:pages},(_,i)=><button key={i} aria-current={page===i?'page':undefined} aria-label={'第 '+(i+1)+' 页'} onClick={()=>{go(i);input.current?.focus();}}><i/></button>)}</div>
    {(notice || state.statusMessage || (shown.length>0 && apps.error)) && <p className="launchpad-status" role="status">{notice || state.statusMessage || apps.error}</p>}
    {editor && <CategoryEditor initial={categories.find(c=>c.id===editor.id)} seed={editor.seed} groups={categories} apps={catalogTiles}
      save={saveCategory} close={()=>setEditor(null)} remove={()=>{if (!editor.id || !writable) return; const id=editor.id;
        mutateStore(s=>{s.launchpadCategories=s.launchpadCategories.filter(g=>g.id!==id); delete s.launchpadOrders[id];});setEditor(null);choose('all');}}/>}
  </main>;
}
