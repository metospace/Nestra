import { AppWindow, Copy, Ellipsis, File, Folder, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { DesktopEntry } from '@/types';

interface Props {
  entry: DesktopEntry;
  icon: string | null;
  selected: boolean;
  menuOpen: boolean;
  select: () => void;
  setMenuOpen: (open: boolean) => void;
  open: () => void;
  reveal: () => void;
  copy: () => void;
}

export default function SearchResultCard({entry, icon, selected, menuOpen, select, setMenuOpen, open, reveal, copy}: Props) {
  const Icon = entry.isApplication ? AppWindow : entry.kind === 'folder' ? Folder : File;
  const name = entry.kind === 'shortcut' ? entry.name.replace(/\s+[-–—]\s+(?:快捷方式|shortcut)$/i, '') || entry.name : entry.name;
  return <div role="listitem" data-search-active={selected} className={'navigation-result' + (selected ? ' is-active' : '')}
    onFocus={select} onPointerMove={select} onContextMenu={event => {
      if (!event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      select();
      setMenuOpen(true);
    }}>
    <button type="button" className="result-main" aria-label={entry.name} title={entry.name + '\n' + entry.path} onClick={open}>
      {icon ? <img src={icon} className="search-icon" alt=""/> : <Icon className="result-icon" aria-hidden="true"/>}
      <span className="result-copy">
        <strong>{name}</strong>
        <span className="source-badge">{entry.sourceLabel}</span>
      </span>
    </button>
    <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <Button type="button" className="result-more" size="icon-xs" variant="ghost"
          aria-label={'更多操作，' + entry.name} title="更多操作"><Ellipsis/></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={10} className="search-card-menu" aria-label={entry.name + '的操作'}>
        {entry.kind !== 'shell' && <DropdownMenuItem onSelect={reveal}><FolderOpen/>打开所在位置</DropdownMenuItem>}
        <DropdownMenuItem onSelect={copy}><Copy/>复制路径</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
