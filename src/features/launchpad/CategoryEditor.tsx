import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { LaunchpadCategory } from '@/types';
import { matchesNameInitials } from '@/lib/nameInitials';
import { presets, type AppTile } from './model';

export function CategoryEditor({ initial, seed, groups, apps, save, remove, close }: {
  initial?: LaunchpadCategory; seed?:string[]; groups: LaunchpadCategory[]; apps: AppTile[];
  save: (name:string, ids:string[]) => void; remove: () => void; close: () => void;
}) {
  const [name,setName] = useState(initial?.name ?? '');
  const [query,setQuery] = useState('');
  const [members,setMembers] = useState(new Set(initial?.appIds ?? seed ?? []));
  const [confirm,setConfirm] = useState(false);
  const title = name.trim(), needle = query.trim().toLowerCase();
  const duplicate = ['所有', '系统应用', ...presets.map(p => p[1]), ...groups.filter(g => g.id !== initial?.id).map(g => g.name)]
    .some(n => n.toLowerCase() === title.toLowerCase());
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="launchpad-editor" aria-describedby={undefined}>
      <DialogTitle>{initial ? '编辑分类' : '新建分类'}</DialogTitle>
      <label>分类名称<Input autoFocus maxLength={40} value={name} placeholder="例如 工作常用" onChange={e => setName(e.target.value)}/></label>
      {duplicate && <p role="alert">这个分类名称已在使用</p>}
      <label>选择应用<Input value={query} placeholder="搜索应用" onChange={e => setQuery(e.target.value)}/></label>
      <div className="launchpad-members">
        {apps.filter(a => !needle || a.name.toLowerCase().includes(needle) || matchesNameInitials(a.name,needle)).map(a =>
          <label key={a.id}><Checkbox checked={members.has(a.id)} onCheckedChange={checked => setMembers(old => {
            const next = new Set(old); if (checked === true) next.add(a.id); else next.delete(a.id); return next;
          })}/>{a.name}</label>)}
      </div>
      <div className="launchpad-editor-actions">{initial && <Button variant="ghost" onClick={() => confirm ? remove() : setConfirm(true)}>{confirm ? '确认删除分类' : '删除分类'}</Button>}
        <Button variant="outline" onClick={close}>取消</Button>
        <Button disabled={!title || duplicate} onClick={() => save(title, [...members])}>保存</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
