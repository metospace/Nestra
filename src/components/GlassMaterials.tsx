// Circular lens profile and continuous-corner function ported from Atrium
// (glass.hlsl and corner_profile.h). The SVG filter samples the composited
// backdrop; it never displaces the text or input target above it.
import { useLayoutEffect } from 'react';
import { backdropInkSampler } from './backdropInk';

const svgNS = 'http://www.w3.org/2000/svg';
const surfaces = ':is(.nestra-panel,.desktop-search,.specimen-bar)[data-material="glass"]';
const windowPanes = ':root[data-material="glass"] .control-center[data-page="launcher"] .manager-card, .desktop-quick-window[data-material="glass"] :is(.desktop-quick-heading,.desktop-quick-sidebar)';
const menus = ':root[data-material="glass"] :is([data-slot="context-menu-content"],[data-slot="dropdown-menu-content"],[data-slot="select-content"],[data-slot="popover-content"],[data-slot="dialog-content"])';
const selector = [surfaces, windowPanes, menus].join(',');

function svg(name: string, attributes: Record<string, string>) {
  const element = document.createElementNS(svgNS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function lensMap(w: number, h: number, radius: number, edge: number) {
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 640 / Math.max(w, h));
  canvas.width = Math.max(1, Math.ceil(w * scale));
  canvas.height = Math.max(1, Math.ceil(h * scale));
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  const r = Math.min(radius, w / 2, h / 2);
  const reach = Math.min(1.6 * r, w / 2, h / 2);
  const v2 = (1 - (1 - Math.SQRT1_2) * r / (reach || 1)) ** 2;
  const a = Math.max(.02, (2 * v2 * v2 - v2) / (1 - v2 || 1));
  function distance(x: number, y: number) {
    const qx = Math.abs(x - w / 2) - w / 2 + reach;
    const qy = Math.abs(y - h / 2) - h / 2 + reach;
    if (Math.min(qx, qy) <= 0 || !reach) return Math.max(qx, qy) - reach;
    const u = qx / reach, v = qy / reach;
    const du = a + (1 - a) * u*u, dv = a + (1 - a) * v*v;
    const f = u**4 / du + v**4 / dv - 1;
    const gx = 2*u**3*(a+du)/(du*du), gy = 2*v**3*(a+dv)/(dv*dv);
    return f * reach / Math.max(1e-6, Math.hypot(gx, gy));
  }
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const px = (x + .5) * w / canvas.width, py = (y + .5) * h / canvas.height;
    let dx = 0, dy = 0;
    if (Math.min(px, py, w-px, h-py) < reach + edge) {
      const t = Math.max(0, 1 - Math.max(0, -distance(px,py)) / edge);
      if (t > 0) {
        const gx = distance(px+1,py) - distance(px-1,py);
        const gy = distance(px,py+1) - distance(px,py-1);
        const offset = (1-Math.sqrt(1-t*t)) / (Math.hypot(gx,gy) || 1);
        dx = -gx * offset; dy = -gy * offset;
      }
    }
    const i = (y*canvas.width + x)*4;
    pixels.data[i] = 128 + dx*127; pixels.data[i+1] = 128 + dy*127;
    pixels.data[i+3] = 255;
  }
  ctx.putImageData(pixels,0,0);
  return canvas.toDataURL();
}

// Atrium samples red and blue from opposite sides of the green ray.
// Overlay the isolated channels additively, preserving the source alpha.
function opticalPrimitives(map: string, width: number, height: number, dispersion: number) {
  // feImage percentages resolve against the hidden SVG viewport in Chromium.
  // Use the surface's dimensions so the displacement map has a real image area.
  const nodes: Element[] = [svg('feImage',{href:map,x:'0',y:'0',width:String(width),height:String(height),preserveAspectRatio:'none',result:'lens'})];
  const rays = dispersion > 0 ? [1+dispersion,1,1-dispersion] : [1];
  rays.forEach((factor, channel) => {
    nodes.push(svg('feDisplacementMap',{in:'SourceGraphic',in2:'lens',xChannelSelector:'R',yChannelSelector:'G','data-ray':String(factor)}));
    if (rays.length===1) return;
    const matrix = Array<number>(20).fill(0);
    matrix[channel*6]=1; matrix[18]=1;
    nodes.push(svg('feColorMatrix',{type:'matrix',values:matrix.join(' '),result:'c'+channel}));
  });
  if (rays.length===3) {
    nodes.push(svg('feComposite',{in:'c0',in2:'c1',operator:'arithmetic',k2:'1',k3:'1',result:'rg'}),
      svg('feComposite',{in:'rg',in2:'c2',operator:'arithmetic',k2:'1',k3:'1'}));
  }
  return nodes;
}

export function GlassMaterials() {
  useLayoutEffect(() => {
    const host = svg('svg', { width:'0', height:'0', 'aria-hidden':'true' });
    Object.assign(host.style,{position:'absolute',pointerEvents:'none'});
    const defs = svg('defs', {}); host.append(defs); document.documentElement.append(host);
    const active = new Map<HTMLElement, { filter: Element; signature: string; map: string; dispersion: number; strength: number }>();
    const accessible = matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)');
    const desktop = document.body.dataset.window === 'desktop';
    let frame = 0, serial = 0;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
    let disposed=false;
    const chooseInk=backdropInkSampler(()=>{if(!disposed)schedule();});
    const sizes = new ResizeObserver(schedule);
    function sync() {
      frame = 0;
      const nodes = new Set(accessible.matches ? [] : document.querySelectorAll<HTMLElement>(selector));
      for (const [el, info] of active) if (!nodes.has(el)) {
        sizes.unobserve(el); info.filter.remove(); active.delete(el); delete el.dataset.ink; el.style.removeProperty('--optical-filter');
      }
      const masks: string[] = [];
      for (const el of nodes) {
        const box = el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
        if (!w || !h) continue;
        const style = getComputedStyle(el);
        if (el.matches(surfaces)) chooseInk(el,box,style);
        const radius = Math.min(parseFloat(style.borderTopLeftRadius) || 0, w/2, h/2);
        const edge = Math.max(2, Math.min(32, Number(style.getPropertyValue('--lens-width').trim() || 14)));
        const strength = Math.max(0, Math.min(48, Number(style.getPropertyValue('--lens-strength').trim() || 24)));
        if (desktop && style.visibility !== 'hidden' && Number(style.opacity) !== 0) {
          const {left:x,top:y,width:bw,height:bh}=box;
          const r=Math.min(radius,bw/2,bh/2);
          masks.push(`M${x+r} ${y}h${bw-2*r}q${r} 0 ${r} ${r}v${bh-2*r}q0 ${r} ${-r} ${r}h${2*r-bw}q${-r} 0 ${-r} ${-r}v${2*r-bh}q0 ${-r} ${r} ${-r}Z`);
        }
        let info = active.get(el);
        if (!info) {
          const id = 'nestra-lens-' + ++serial;
          const filter = svg('filter',{id, x:'0%', y:'0%', width:'100%', height:'100%', 'color-interpolation-filters':'sRGB'});
          defs.append(filter); sizes.observe(el); info = {filter,signature:'',map:'',dispersion:-1,strength:-1}; active.set(el,info);
          el.style.setProperty('--optical-filter', `url("#${id}")`);
        }
        const signature = [w,h,radius,edge].join('/');
        const dispersion = Math.max(0,Math.min(.35,Number(style.getPropertyValue('--lens-dispersion').trim() || .12)));
        const geometryChanged = info.signature !== signature;
        if (geometryChanged) {
          info.map = lensMap(w,h,radius,edge);
          info.signature = signature;
        }
        if (geometryChanged || info.dispersion !== dispersion) {
          info.filter.replaceChildren(...opticalPrimitives(info.map,w,h,dispersion));
          info.dispersion=dispersion; info.strength=-1;
        }
        if (info.strength !== strength) {
          for (const ray of info.filter.querySelectorAll('[data-ray]')) ray.setAttribute('scale',String(strength*2*Number(ray.getAttribute('data-ray'))));
          info.strength=strength;
        }
      }
      const wallpaper = desktop && document.getElementById('optical-backdrop');
      if (wallpaper) {
        const clip = masks.length ? `path('${masks.join(' ')}')` : 'inset(50%)';
        if (wallpaper.style.clipPath !== clip) wallpaper.style.clipPath = clip;
      }
    }
    const changes = new MutationObserver(records => {
      if (records.some(r => !(r.target instanceof Element && r.target.closest('#optical-backdrop')))) schedule();
    });
    changes.observe(document.body,{subtree:true, childList:true,attributes:true,attributeFilter:['data-material','style','class','data-state']});
    changes.observe(document.documentElement,{attributes:true,attributeFilter:['data-material','style','class']});
    accessible.addEventListener('change',schedule); window.addEventListener('resize',schedule);
    document.addEventListener('scroll',schedule,true); schedule();
    return () => {
      disposed=true; cancelAnimationFrame(frame); changes.disconnect(); sizes.disconnect(); host.remove();
      for (const el of active.keys()) el.style.removeProperty('--optical-filter');
      accessible.removeEventListener('change',schedule); window.removeEventListener('resize',schedule); document.removeEventListener('scroll',schedule,true);
    };
  }, []);
  return null;
}
