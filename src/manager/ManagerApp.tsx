import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { ArchiveRestore, Folders, Grid3X3, House, LoaderCircle, Monitor, Palette, PanelsTopLeft, RefreshCw, Search, Settings2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { AppearancePage } from './AppearancePage';
import NestraLogo from '@/components/NestraLogo';
import SearchPanel from '@/features/SearchPanel';
import EverythingSetup from '@/features/EverythingSetup';
import { refreshEverythingStatus } from '@/stores/everythingSetup';
import StatusNotice from '@/components/StatusNotice';
import { confirmDialog, mutateStore, useGlobalAppearanceForAll, initialize, refreshDisplays, rescan, setHideNativeIcons, setPaused, setStartWithWindows, showStatus, useNestra } from '@/stores/state';
import { openLaunchpad, requestOpenSearch } from '@/lib/tauri';
import WorkspaceOverview from './WorkspaceOverview';
import FileManagement from './FileManagement';
import WidgetManagement from './WidgetManagement';
import LayoutManagement from './LayoutManagement';
import DataManagement from './DataManagement';
import { PageHeading, Section } from './primitives';
import './manager.css';

const sections = [
  { id: 'overview', label: '桌面空间', icon: House, group: '工作空间' },
  { id: 'files', label: '文件与收纳', icon: Folders, group: '工作空间' },
  { id: 'widgets', label: '小组件', icon: PanelsTopLeft, group: '工作空间' },
  { id: 'search', label: '搜索', icon: Search, group: '工作空间' },
  { id: 'appearance', label: '材质', icon: Palette, group: '外观' },
  { id: 'layout', label: '布局与显示器', icon: Monitor, group: '偏好设置' },
  { id: 'data', label: '数据与恢复', icon: ArchiveRestore, group: '偏好设置' },
  { id: 'system', label: '系统', icon: Settings2, group: '偏好设置' },
] as const;
type SectionId = typeof sections[number]['id'];

export default function ManagerApp() {
  const store = useNestra();
  const [section, setSection] = useState<SectionId>('appearance');
  const [scene,setScene]=useState('flow');
  const [initialId, setInitialId] = useState('');
  const [addSignal, setAddSignal] = useState(0);
  const [creationKind, setCreationKind] = useState<'zone' | 'folder'>();
  const [refreshing, setRefreshing] = useState(false);
  const reducedMotion = useReducedMotion();
  const main = useRef<HTMLElement>(null);
  const currentWindow = getCurrentWebviewWindow();
  const navigate = (id: string, objectId?: string) => { if (sections.some(item => item.id === id)) setSection(id as SectionId); setInitialId(objectId ?? ''); setAddSignal(0); };
  const add = (kind?: 'zone' | 'folder') => { setCreationKind(kind); setInitialId(''); setSection('files'); setAddSignal(value => value + 1); };
  const refresh = async () => { setRefreshing(true); try { await rescan(); await refreshDisplays(); await refreshEverythingStatus(true); } catch (error) { showStatus(`刷新失败：${error}`); } finally { setRefreshing(false); } };
  useEffect(() => {
    let cancelled = false;
    let unlisten: (() => void) | undefined;
    void (async () => {
      await initialize();
      if (cancelled) return;
      void refresh();
      const stop = await currentWindow.listen<{ module: string; objectId?: string }>('nestra://manager-route', event => navigate(event.payload.module === 'surfaces' ? 'appearance' : event.payload.module, event.payload.objectId));
      if (cancelled) stop(); else unlisten = stop;
    })().catch(error => showStatus(`初始化失败：${error}`));
    return () => { cancelled = true; unlisten?.(); };
  }, []);
  useEffect(() => { main.current?.scrollTo({ top: 0 }); }, [section]);
  const independentCount = Object.values(store.panelLayouts).filter(layout => layout.appearance).length;
  const unifyAppearance = async () => { if (await confirmDialog('将所有收纳栏恢复为全局风格？已有独立样式将被替换，位置和文件显示布局保留。')) useGlobalAppearanceForAll(); };
  const current = sections.find(item => item.id === section)!;
  return <div className="control-center" data-page={section} style={{'--preview-photo': `url("/assets/atrium-scenes/${scene}.jpg")`} as CSSProperties}>
    <header className="manager-titlebar">
      <Button variant="ghost" className="manager-brand" onClick={() => navigate('overview')} aria-label="返回桌面空间"><NestraLogo className="manager-logo"/><strong>Nestra</strong><span>控制中心</span></Button>
      <div className="titlebar-actions"><Button size="sm" variant="ghost" aria-label="刷新内容" title="刷新内容" disabled={refreshing} onClick={()=>void refresh()}><RefreshCw className={refreshing ? 'animate-spin' : ''}/></Button><Button size="sm" variant="ghost" className="manager-global-search" aria-label="搜索文件和应用" onClick={() => void requestOpenSearch()}><Search/><span>搜索文件、应用</span><kbd>Ctrl Alt F</kbd></Button></div>
    </header>
    <div className="manager-workspace">
      <div className="manager-navigation-panel">
        <aside className="manager-sidebar"><nav aria-label="控制中心导航">{['外观','工作空间','偏好设置'].map(group => <div className="nav-group" key={group}><span className="nav-group-label">{group}</span>{sections.filter(item => item.group === group).map(item => <Button key={item.id} aria-label={item.label} title={item.label} variant="ghost" className={`manager-nav-item ${section === item.id ? 'is-active' : ''}`} aria-current={section === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}><item.icon/><span>{item.label}</span></Button>)}</div>)}</nav><div className="sidebar-caption"><span className={`status-dot ${store.paused ? 'is-paused' : ''}`}/><span>{store.paused ? '桌面内容已暂停' : '桌面内容运行中'}</span></div></aside>
      </div>
      <main ref={main} className="manager-main" aria-label={current.label}>
        {store.persistenceBlocked && <div className="error-callout" role="alert">配置加载失败或版本不兼容，已阻止写入以保护原配置。请检查数据与恢复，或使用与配置版本一致的程序。</div>}
        {!store.ready ? <div className="manager-empty" role="status"><LoaderCircle className="animate-spin"/><p>正在加载工作空间…</p></div> : <motion.div key={section} initial={reducedMotion ? false : { opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .14 }} className={section === 'appearance' ? 'manager-page material-layout' : 'manager-page'}>
          {section === 'overview' && <WorkspaceOverview onNavigate={navigate} onAdd={add}/>}
          {section === 'files' && <FileManagement initialId={initialId} addSignal={addSignal} initialKind={creationKind}/>}
          {section === 'widgets' && <WidgetManagement/>}
          {section === 'layout' && <LayoutManagement/>}
          {section === 'data' && <DataManagement/>}
          {section === 'search' && <><PageHeading title="搜索" description="查找桌面、收纳区、映射目录、已安装应用和全盘索引中的内容。"><Button variant="outline" title="Ctrl + Alt + L" onClick={() => void openLaunchpad().catch(() => showStatus("暂时无法打开应用启动台"))}><Grid3X3/>应用启动台</Button></PageHeading><SearchPanel/></>}
          {section === 'appearance' && <AppearancePage scene={scene} setScene={setScene} appearance={store.appearance} independentCount={independentCount} unify={()=>void unifyAppearance()}/>}
          {section === 'system' && <><PageHeading title="系统" description="管理桌面层、Windows 启动行为与搜索服务。"/><Section title="桌面与启动"><div className="settings-row"><div><h3>显示桌面内容</h3><p>暂停时隐藏面板和小组件，配置与内容保留。</p></div><Switch checked={!store.paused} aria-label="显示桌面内容" onCheckedChange={value => void setPaused(!value)}/></div><div className="settings-row"><div><h3>随 Windows 启动</h3><p>登录后自动恢复桌面工作空间。</p></div><Switch checked={store.startWithWindows} aria-label="随 Windows 启动" onCheckedChange={value => void setStartWithWindows(value)}/></div><div className="settings-row"><div><h3>隐藏原生桌面图标</h3><p>开启后由 Nestra 接管显示。暂停或退出时恢复原生图标。</p></div><Switch checked={store.hideNativeIcons} aria-label="隐藏原生桌面图标" onCheckedChange={value => void setHideNativeIcons(value)}/></div></Section><Section title="顶部收纳栏">
            <div className="settings-row"><div><h3>在屏幕顶部悬停展开</h3><p>移到主显示器顶部中央即可展开，离开后完全隐藏。可拖入或点加号添加最多四个文件或文件夹，右键移除引用。</p></div>
              <Switch aria-label="启用顶部收纳栏" checked={store.topShelfEnabled} onCheckedChange={value => mutateStore(draft => { draft.topShelfEnabled = value; })}/>
            </div>
          </Section><Section title="全局搜索" action={<kbd>Ctrl + Alt + F</kbd>}><EverythingSetup/><Button className="mt-3" variant="outline" onClick={() => void requestOpenSearch()}><Search/>打开全局搜索</Button></Section><Section title="关于 Nestra"><p className="muted-text">桌面工作空间 · 配置格式 v2</p><p className="muted-text">关闭控制中心会隐藏窗口；完全退出请使用系统托盘菜单。</p></Section></>}
        </motion.div>}
      </main>
    </div>
    {(section !== 'search' || !store.statusAction) && <StatusNotice/>}
  </div>;
}
