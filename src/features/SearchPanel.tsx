import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Search, X, FolderOpen, Copy, AppWindow, Folder, File, LoaderCircle, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import SearchResultCard from './SearchResultCard';
import StatusNotice from '@/components/StatusNotice';
import EverythingSetup from '@/features/EverythingSetup';
import { useEverythingSetup } from '@/stores/everythingSetup';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cachedIconUrl, mutateStore, searchWithDetails, showStatus, useNestra } from '@/stores/state';
import { desktopQuickStep } from '@/lib/desktopQuick';
import { launchEntry, revealEntry, recentLaunches, scanApplications } from '@/lib/tauri';
import type { SearchScope, SearchResult } from '@/lib/search';
import type { DesktopEntry } from '@/types';
const scopeLabels: Record<SearchScope,string> = {desktop:'桌面', zones:'收纳区', applications:'应用', mappings:'映射文件夹', everything:'全盘文件', all:'全部'};
const windowScopes: SearchScope[] = ['desktop','zones','applications','mappings','everything','all'];
const panelScopes: SearchScope[] = ['all','applications','desktop','zones','mappings','everything'];
export default function SearchPanel({compact = false, cards = false, initialQuery = '', focusSignal = 0, onClose}: {compact?:boolean;cards?:boolean;initialQuery?:string;focusSignal?:number;onClose?:()=>void}) {
  const state = useNestra();
  const { status: everythingStatus } = useEverythingSetup();
  const [query,setQuery]=useState(initialQuery),[scope,setScope]=useState<SearchScope>(cards ? 'desktop' : 'all');
  const [menuEntry, setMenuEntry] = useState<string | null>(null);
  const [indexFailed,setIndexFailed]=useState(false);
  const [results,setResults]=useState<DesktopEntry[]>([]),[message,setMessage]=useState(''),[loading,setLoading]=useState(false),[active,setActive]=useState(0),[visibleCount,setVisibleCount]=useState(24),[refresh,setRefresh]=useState(0);
  const input=useRef<HTMLInputElement>(null),root=useRef<HTMLDivElement>(null),resultsRef=useRef(results),activeRef=useRef(active),revision=useRef(0);
  const grid = useRef<HTMLDivElement>(null);
  const keyboardSelection = useRef(false);
  const defaultDesktop = cards && scope === 'desktop';
  resultsRef.current=results;activeRef.current=active;
  useEffect(()=>setQuery(initialQuery),[initialQuery]);
  useEffect(()=>{setVisibleCount(24);setResults([]);setActive(0);setMenuEntry(null);},[query,scope]);
  useEffect(()=>{
    const current=++revision.current;setLoading(true);setMessage('');setIndexFailed(false);
    const timer=window.setTimeout(async()=>{
      const apply=(found:SearchResult)=>{if(current!==revision.current)return;const selected=resultsRef.current[activeRef.current]?.id;const next=Math.max(0,found.entries.findIndex(entry=>entry.id===selected));resultsRef.current=found.entries;activeRef.current=next;setResults(found.entries);setMessage(found.message);setIndexFailed(found.indexAvailable===false);setActive(next);setVisibleCount(value=>Math.max(value,next+1));};
      try{apply(await searchWithDetails(query,scope,apply));}catch(error){if(current===revision.current)setMessage(`搜索失败：${error}`);}finally{if(current===revision.current)setLoading(false);}
    },140);
    return()=>{window.clearTimeout(timer);revision.current++;};
  },[query,scope,refresh,state.entries,state.applications,everythingStatus?.running]);
  async function refreshApps(){try{const apps=await scanApplications();mutateStore(s=>{s.applications=apps;});showStatus(`应用目录已刷新：${apps.length} 项`);setRefresh(v=>v+1);}catch(error){showStatus(`应用目录刷新失败：${error}`);}}
  useEffect(()=>{
    let live=true;
    void recentLaunches().then(paths=>{if(live){mutateStore(s=>{s.recentLaunchPaths=paths;});setRefresh(v=>v+1);}}).catch(()=>{});
    if (cards) {
      setMenuEntry(null);
      setScope('desktop');
      setActive(0);
      setVisibleCount(24);
      root.current?.querySelector('.navigation-content')?.scrollTo(0,0);
    }
    if(compact){input.current?.focus();input.current?.select();}
    return()=>{live=false;};
  },[focusSignal,compact,cards]);
  useEffect(() => {
    if (!keyboardSelection.current) return;
    keyboardSelection.current = false;
    root.current?.querySelector('[data-search-active="true"]')?.scrollIntoView({block:'nearest'});
  }, [active]);
  async function open(entry:DesktopEntry){try{await launchEntry(entry);if(compact)onClose?.();}catch(error){showStatus(`无法打开「${entry.name}」：${error}`);}}
  async function reveal(entry:DesktopEntry){try{await revealEntry(entry.path);}catch(error){showStatus(`无法定位：${error}`);}}
  async function copy(entry:DesktopEntry){try{await navigator.clipboard.writeText(entry.path);showStatus('路径已复制');}catch{showStatus('无法复制路径');}}
  function onKey(event:KeyboardEvent){
    if(event.nativeEvent.isComposing||event.keyCode===229)return;
    const target = event.target as HTMLElement;
    if (target.closest('[data-everything-setup], [role="menu"]')) return;
    if (cards && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      const entry = results[active];
      if (entry && (target === input.current || target.closest('.navigation-result'))) {
        event.preventDefault();
        setMenuEntry(entry.id);
      }
      return;
    }
    if(event.key==='Escape'){event.preventDefault();onClose?.();}
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || (cards && horizontal)) {
      const mainButton = target.closest('.result-main');
      if (!results.length || (!mainButton && target.closest('[role="tablist"],button'))) return;
      if (horizontal && target === input.current && query) return;
      event.preventDefault();
      const columns = cards && grid.current ? getComputedStyle(grid.current).gridTemplateColumns.split(' ').length : 1;
      const next = desktopQuickStep(active, results.length, columns, event.key);
      keyboardSelection.current = next !== active;
      setActive(next);
      setVisibleCount(count => Math.max(count, next + 1));
      if (mainButton) input.current?.focus({preventScroll:true});
    }
    if(event.key==='Enter'&&!(event.target as HTMLElement).closest('button')&&results[active]){event.preventDefault();void open(results[active]);}
  }
  return <div ref={root} className={`navigation-panel ${compact?'is-compact':''}`} onKeyDown={onKey}>
    <div className="navigation-input"><label className="navigation-query"><Search className="size-5 text-muted-foreground"/><Input ref={input} data-search-input value={query} onChange={e=>setQuery(e.target.value)} placeholder={defaultDesktop ? "搜索桌面和收纳区…" : "搜索文件、文件夹和应用…"} aria-label="搜索文件、文件夹和应用" className="h-10 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"/></label>{compact&&<Button variant="ghost" size="icon-sm" aria-label="关闭搜索" onClick={onClose}><X/></Button>}</div>
    <Tabs value={scope} onValueChange={value=>setScope(value as SearchScope)} className="navigation-scopes"><TabsList variant="line" aria-label="搜索范围">{(cards ? windowScopes : panelScopes).map(id=><TabsTrigger key={id} value={id}>{scopeLabels[id]}</TabsTrigger>)}</TabsList></Tabs>
    <div className="navigation-content">
    <p className="navigation-status" role="status">{loading&&<motion.span animate={{rotate:360}} transition={{repeat:Infinity,duration:1,ease:'linear'}}><LoaderCircle className="size-3.5"/></motion.span>}{message||'准备搜索'}{!query.trim()&&state.recentLaunchPaths.length>0&&<span> · 本次运行最近打开的项目优先</span>}</p>
    {(scope === 'all' || scope === 'everything') && <EverythingSetup compact={compact} hideWhenReady/>}
    {indexFailed && <div className="navigation-status flex items-center justify-between gap-3" role="alert"><span>全盘索引查询未完成，可保留关键词重试。</span><Button size="sm" variant="outline" disabled={loading} onClick={()=>setRefresh(value=>value+1)}><RefreshCw/>重试搜索</Button></div>}
    {state.statusAction&&<StatusNotice inline/>}
    <div ref={grid} className="navigation-results" role="list" aria-label="搜索结果">{results.slice(0,visibleCount).map((entry,index)=>{
      const icon = cachedIconUrl(entry.path);
      if (cards) return <SearchResultCard key={entry.id} entry={entry} icon={icon} selected={index === active}
        select={() => { if (index !== active) setActive(index); }} menuOpen={menuEntry === entry.id}
        setMenuOpen={opened => setMenuEntry(current => opened ? entry.id : current === entry.id ? null : current)}
        open={() => void open(entry)} reveal={() => void reveal(entry)} copy={() => void copy(entry)}/>;
      const Icon = entry.isApplication ? AppWindow : entry.kind === 'folder' ? Folder : File;
      return <div key={entry.id} role="listitem" data-search-active={index===active} className={`navigation-result ${index===active?'is-active':''}`} onPointerMove={()=>{if (active !== index) setActive(index);}} onFocus={()=>setActive(index)}>{icon?<img src={icon} className="search-icon" alt=""/>:<Icon className="result-icon"/>}<button className="result-main" title={entry.path} onClick={()=>void open(entry)}><strong>{entry.name}</strong><small title={entry.path}>{entry.path}</small></button><span className="source-badge" title={entry.sourceLabel}>{entry.sourceLabel}</span><div className="result-actions">{entry.kind!=='shell'&&<Button size="icon-xs" variant="ghost" aria-label="打开所在位置" title="打开所在位置" onClick={()=>void reveal(entry)}><FolderOpen/></Button>}<Button size="icon-xs" variant="ghost" aria-label="复制路径" title="复制路径" onClick={()=>void copy(entry)}><Copy/></Button></div></div>;
    })}{visibleCount<results.length&&<div className="search-load-more"><Button variant="secondary" onClick={()=>setVisibleCount(v=>v+24)}>继续显示（还有 {results.length-visibleCount} 项）</Button></div>}{!loading&&!results.length&&<div className="manager-empty"><Search/><h3>{indexFailed?'全盘搜索暂时不可用':'没有找到匹配项目'}</h3><p>{indexFailed?'当前没有取得完整搜索结果，请点击重试搜索。':defaultDesktop ? '试试文件名、应用名或收纳区名称。' : '试试其他关键词或搜索范围。'}</p></div>}</div>
    </div>
    {!compact&&<div className="settings-row"><div><strong>搜索来源</strong><p>{everythingStatus?.message || '正在检测 Everything…'} · 应用目录 {state.applications.length} 项</p></div><div className="flex gap-2"><Button variant="outline" onClick={()=>void refreshApps()}>刷新应用目录</Button></div></div>}
    <footer className="navigation-footer"><span className="navigation-keys"><kbd>{cards ? '↑↓←→' : '↑↓'}</kbd> 选择　<kbd>Enter</kbd> 打开　<kbd>Esc</kbd> 关闭</span><span>{Math.min(visibleCount,results.length)} / {results.length} 个已加载结果</span></footer>
  </div>;
}
