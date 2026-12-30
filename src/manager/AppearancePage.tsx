import type { CSSProperties } from 'react';
import { Check, Folder, FileText, Image, Search, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { FormSelect, Field } from './primitives';
import { setAppearance } from '@/stores/state';
import { cornerRadii } from '@/domain/presentation';
import type { AppearanceSettings, SurfaceMaterial } from '@/types';

const scenes = [{id:'flow',name:'流动'}, {id:'paper',name:'纸面'}, {id:'geometry',name:'几何'}, {id:'layers',name:'层叠'}];
const presets: { id:SurfaceMaterial; name:string }[] = [
  {id:'glass', name:'流光玻璃'}, {id:'matte', name:'磨砂'}, {id:'clear', name:'清透'}, {id:'acrylic', name:'亚克力'}
];
const sceneUrl = (id:string) => `url("/assets/atrium-scenes/${id}.jpg")`;
function Range({name,value,min,max,unit,update,disabled=false}: {name:string;value:number;min:number;max:number;unit:string;disabled?:boolean;update:(n:number)=>void}) {
  return <div className="optical-range"><div><span>{name}</span><output>{value}{unit}</output></div>
    <Slider disabled={disabled} aria-label={name} min={min} max={max} step={1} value={[value]} onValueChange={([n])=>{if(n!==undefined)update(n);}}/></div>;
}

export function AppearancePage({appearance:a, independentCount, unify, scene, setScene}: {appearance:AppearanceSettings;independentCount:number;unify:()=>void;scene:string;setScene:(scene:string)=>void}) {
  const active = presets.find(p=>p.id===a.surfaceMaterial)!;
  const optics = a.surfaceMaterial === 'glass';
  return <div className="material-page">
    <section className="material-work">
      <header className="page-heading"><div><h1>材质</h1><p>调整桌面收纳区、快开窗口和小组件的玻璃外观。</p></div></header>
      <div className="material-photo" style={{backgroundImage:sceneUrl(scene)}} aria-label="桌面材质实时预览">
        <div className="specimen-bar nestra-panel" data-material={a.surfaceMaterial} data-border={a.borderStyle}
          style={{'--panel-radius':cornerRadii[a.cornerStyle]+'px','--panel-opacity':a.panelOpacity} as CSSProperties}>
          <span className="specimen-icon folder"><Folder/></span><span className="specimen-icon document"><FileText/></span>
          <span className="specimen-icon picture"><Image/></span><i/><Search/><strong>桌面快开</strong>
        </div>
        <div className="scene-picker" role="group" aria-label="预览背景">{scenes.map(s=><button type="button" key={s.id} aria-label={s.name} title={s.name} aria-pressed={scene===s.id} style={{backgroundImage:sceneUrl(s.id)}} onClick={()=>setScene(s.id)}/>)}</div>
      </div>
      <h2>材质预设</h2>
      <div className="material-presets" role="group" aria-label="桌面材质">{presets.map(p=><button type="button" key={p.id} aria-pressed={a.surfaceMaterial===p.id} onClick={()=>setAppearance({surfaceMaterial:p.id})}>
        <span className="material-swatch" style={{backgroundImage:sceneUrl(scene)}}><i data-sample={p.id}/></span>
        <span>{p.name}{a.surfaceMaterial===p.id && <Check size={15}/>}</span>
      </button>)}</div>
      <h2>质感</h2><div className="material-tuning"><div className="material-tile"><Range name="面板不透明度" value={Math.round(a.panelOpacity*100)} min={45} max={100} unit="%" update={n=>setAppearance({panelOpacity:n/100})}/></div>
      {optics && <div className="material-tile"><Range name="玻璃模糊" min={0} max={8} value={a.glassBlur??0} unit=" px" update={n=>setAppearance({glassBlur:n})}/></div>}
    </div></section>
    <aside className="material-inspector" aria-label="材质检查器">
      <div className="inspector-group"><h2>边缘 <button type="button" title="恢复默认边缘" aria-label="恢复默认边缘" disabled={!optics} onClick={()=>setAppearance({refraction:24,lensWidth:14,dispersion:.12})}><RotateCcw size={15}/></button></h2>
      <fieldset disabled={!optics}><Range disabled={!optics} name="折射强度" min={0} max={48} value={a.refraction??24} unit=" px" update={n=>setAppearance({refraction:n})}/>
      <Range disabled={!optics} name="边缘宽度" min={2} max={32} value={a.lensWidth??14} unit=" px" update={n=>setAppearance({lensWidth:n})}/>
      <Range disabled={!optics} name="色散" min={0} max={35} value={Math.round((a.dispersion??.12)*100)} unit="%" update={n=>setAppearance({dispersion:n/100})}/></fieldset>
      {!optics && <small>{active.name}材质不使用边缘折射。</small>}</div>
      {optics && <div className="inspector-group"><h2>光影</h2><Range name="边缘高光" min={0} max={100} value={Math.round((a.glassHighlight??.8)*100)} unit="%" update={n=>setAppearance({glassHighlight:n/100})}/></div>}
      <div className="inspector-group"><h2>轮廓</h2>
        <Field label="圆角"><FormSelect label="圆角" value={a.cornerStyle} options={[{label:'方正',value:'square'},{label:'紧凑',value:'compact'},{label:'标准',value:'standard'},{label:'圆润',value:'rounded'}]} onValueChange={v=>setAppearance({cornerStyle:v as AppearanceSettings['cornerStyle']})}/></Field>
        <Field label="边界"><FormSelect label="边界" value={a.borderStyle} options={[{label:'无边框',value:'none'},{label:'细线',value:'subtle'},{label:'清晰边框',value:'strong'},{label:'阴影',value:'shadow'}]} onValueChange={v=>setAppearance({borderStyle:v as AppearanceSettings['borderStyle']})}/></Field>
      </div>
      <div className="inspector-group"><h2>主题</h2><div className="segment-track" role="group" aria-label="主题">{(['light','dark'] as const).map(theme=><button key={theme} aria-pressed={(a.theme??'light')===theme} onClick={()=>setAppearance({theme})}>{theme==='light'?'浅色':'深色'}</button>)}</div></div>
      <div className="inspector-group"><h2>收纳栏</h2><p>{independentCount?`${independentCount} 个收纳栏设有独立样式。`:'所有收纳栏均跟随全局风格。'}</p>
      <Button variant="outline" disabled={!independentCount} onClick={unify}>统一所有收纳栏</Button></div>
    </aside>
  </div>;
}
