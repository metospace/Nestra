import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { backdropInkSampler } from '@/components/backdropInk';

interface Wallpaper { color: string; monitors: {path:string; revision:number; current:boolean}[] }
export function useLaunchpadAppearance(opening: number, fullscreen: boolean) {
  const root = useRef<HTMLElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const [backdrop, setBackdrop] = useState({image: '', color: '#343c49'});
  useEffect(() => {
    let live = true;
    void invoke<Wallpaper>('desktop_backdrop').then(value => {
      if (!live || !value) return;
      const m = value.monitors.find(m => m.current) ?? value.monitors[0];
      const url = m?.path ? convertFileSrc(m.path) + '?v=' + m.revision : '';
      setBackdrop({color: value.color, image: url ? 'url(' + JSON.stringify(url) + ')' : 'none'});
    }).catch(() => {});
    return () => { live = false; };
  }, [opening, fullscreen]);
  useLayoutEffect(() => {
    const host = root.current, photo = wall.current;
    if (!host || !photo) return;
    let frame = 0, live = true;
    function queue() {
      if (live && !frame) frame = requestAnimationFrame(() => {
        frame = 0;
        for (const el of host!.querySelectorAll<HTMLElement>('[data-caption]')) {
          chooseInk(el, el.getBoundingClientRect(), getComputedStyle(el), photo!);
        }
      });
    }
    const chooseInk = backdropInkSampler(queue);
    const resize = new ResizeObserver(queue), changes = new MutationObserver(queue);
    resize.observe(host);
    changes.observe(host, {subtree:true, childList:true, attributes:true, attributeFilter:['style','aria-pressed']});
    host.addEventListener('scroll', queue, true);
    queue();
    return () => { live = false; cancelAnimationFrame(frame); resize.disconnect(); changes.disconnect(); host.removeEventListener('scroll',queue,true); };
  }, []);
  return {root, wall, backdrop};
}
