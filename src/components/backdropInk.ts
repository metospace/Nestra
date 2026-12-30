// Sample only the picture displayed beneath a glass surface. A small
// thumbnail is enough to select the ink; image decoding happens once per URL.
type Thumbnail = {pixels?: ImageData; width:number; height:number};
const luma = (r:number,g:number,b:number) => .2126*r + .7152*g + .0722*b;

export function backdropInkSampler(schedule:()=>void) {
  const cache = new Map<string,Thumbnail>();
  return (surface:HTMLElement, area:DOMRect, style:CSSStyleDeclaration, backdrop?: HTMLElement) => {
    const cx = area.left + area.width/2, cy = area.top + area.height/2;
    const photo = backdrop ?? surface.closest<HTMLElement>('.material-photo,.workspace-preview-stage,.widget-photo') ??
      Array.from(document.querySelectorAll<HTMLElement>('#optical-backdrop > div')).find(m=>{
        const r=m.getBoundingClientRect();return cx>=r.left && cy>=r.top && cx<r.right && cy<r.bottom;
      });
    if (!photo) return;
    const bg = getComputedStyle(photo);
    const url = bg.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
    const fallback = bg.backgroundColor.match(/[\d.]+/g)?.map(Number);
    let behind = fallback?.length && fallback.length>=3 ? luma(fallback[0]!,fallback[1]!,fallback[2]!) : undefined;
    if (url) {
      let thumb = cache.get(url);
      if (!thumb) {
        thumb={width:0,height:0};
        if(cache.size>=16) cache.delete(cache.keys().next().value!);
        cache.set(url,thumb);
        const img=new Image(); img.crossOrigin='anonymous';
        const target=thumb;
        img.onload=()=>{
          const c=document.createElement('canvas');c.width=64;c.height=64;
          const ctx=c.getContext('2d');if(!ctx)return;
          try{ctx.drawImage(img,0,0,64,64);target.pixels=ctx.getImageData(0,0,64,64);target.width=img.naturalWidth;target.height=img.naturalHeight;schedule();}catch{/* Use the theme ink on restricted image sources. */}
        };
        img.src=url;
      }
      if (!thumb.pixels) return;
      const r=photo.getBoundingClientRect(), {width,height,pixels}=thumb;
      let sw=width, sh=height;
      if (bg.backgroundSize==='cover'||bg.backgroundSize==='contain'){
        const ratio=(bg.backgroundSize==='cover'?Math.max:Math.min)(r.width/width,r.height/height);
        sw*=ratio;sh*=ratio;
      }else if(bg.backgroundSize==='100% 100%'){sw=r.width;sh=r.height;}
      const tiled=bg.backgroundRepeat==='repeat';
      const offsetX=r.left+(tiled?0:(r.width-sw)/2),offsetY=r.top+(tiled?0:(r.height-sh)/2);
      let sum=0,count=0;
      for(const dx of [-.23,0,.23])for(const dy of [-.18,0,.18]){
        let u=(cx+dx*area.width-offsetX)/sw,v=(cy+dy*area.height-offsetY)/sh;
        if(tiled){u-=Math.floor(u);v-=Math.floor(v);}
        if(u<0||u>=1||v<0||v>=1)continue;
        const i=4*(Math.floor(v*64)*64+Math.floor(u*64));
        sum+=luma(pixels.data[i]!,pixels.data[i+1]!,pixels.data[i+2]!);count++;
      }
      if(count)behind=sum/count;
    }
    if(behind===undefined)return;
    const rgba=style.backgroundColor.match(/[\d.]+/g)?.map(Number);
    if(!rgba||rgba.length<3)return;
    const tint=rgba[3]??1;
    const brightness=(behind*(1-tint)+luma(rgba[0]!,rgba[1]!,rgba[2]!)*tint)/255;
    const darkInk=brightness>(surface.dataset.ink==='dark'?.42:.50);
    const ink=darkInk?'dark':'light';
    if(surface.dataset.ink!==ink)surface.dataset.ink=ink;
  };
}
