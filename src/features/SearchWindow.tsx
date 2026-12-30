import { useEffect, useState } from 'react';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { listen } from '@tauri-apps/api/event';
import { initialize, useNestra } from '@/stores/state';
import SearchPanel from './SearchPanel';
import './global-search.css';
export default function SearchWindow() {
  const [focusSignal, setFocusSignal] = useState(0);
  const state = useNestra();
  useEffect(() => {
    const focus = () => setFocusSignal(value => value + 1);
    window.addEventListener('focus', focus);
    const unlisten = listen('nestra://search-focus', focus);
    void initialize();
    return () => { window.removeEventListener('focus', focus); void unlisten.then(dispose => dispose()); };
  }, []);
  return <main className="search-window global-search-window" aria-label="全局搜索"
    data-material={state.appearance.surfaceMaterial} data-border={state.appearance.borderStyle}>
    <SearchPanel compact cards focusSignal={focusSignal} onClose={() => void getCurrentWebviewWindow().hide()}/>
    {state.statusMessage && <p className="navigation-status" role="status">{state.statusMessage}</p>}
  </main>;
}
