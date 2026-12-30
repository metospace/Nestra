import { useEffect, useState, type CSSProperties } from 'react';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';

interface MonitorImage { x:number; y:number; width:number; height:number; path:string; revision:number }
interface Backdrop { monitors: MonitorImage[]; color:string; position:number }

// A clipped backdrop gives WebView2 real wallpaper pixels to refract. The
// surrounding transparent desktop stays with Explorer, including hit testing.
export default function DesktopBackdrop() {
  const [backdrop, setBackdrop] = useState<Backdrop>();
  useEffect(() => {
    let disposed = false, busy = false;
    async function refresh() {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const next = await invoke<Backdrop>('desktop_backdrop');
        if (!disposed && next?.monitors) setBackdrop(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
      } catch { /* Solid-color and unavailable desktop hosts use the transparent fallback. */ }
      finally { busy=false; }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('resize',refresh); document.addEventListener('visibilitychange',refresh);
    return () => { disposed=true; clearInterval(timer); window.removeEventListener('resize',refresh); document.removeEventListener('visibilitychange',refresh); };
  },[]);
  if (!backdrop) return null;
  const span = backdrop.position === 5;
  const monitors = span ? backdrop.monitors.slice(0,1) : backdrop.monitors;
  return <div id="optical-backdrop" aria-hidden="true">{monitors.map((m,index) => {
    const style: CSSProperties = {
      position:'absolute', ...(span ? {inset:0} : {left:m.x,top:m.y,width:m.width,height:m.height}),
      backgroundColor: backdrop.color, backgroundImage: m.path ? `url("${convertFileSrc(m.path)}?v=${m.revision}")` : undefined,
      backgroundSize: ['auto','auto','100% 100%','contain','cover','cover'][backdrop.position],
      backgroundRepeat: backdrop.position === 1 ? 'repeat':'no-repeat',
      backgroundPosition: backdrop.position === 1 ? 'top left':'center'
    };
    return <div key={index} style={style}/>;
  })}</div>;
}
