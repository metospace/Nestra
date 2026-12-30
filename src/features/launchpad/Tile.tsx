import { useDraggable, useDroppable } from '@dnd-kit/core';
import { Folder } from 'lucide-react';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu';
import type { AppTile } from './model';

export function TileArt({tile, icon, imageFailed}: {
  tile: AppTile; icon?: string | null; imageFailed?: () => void;
}) {
  return <span className="launchpad-art" aria-hidden="true">
    {!tile.app ? <Folder/> : icon ? <img src={icon} alt="" draggable={false} onError={imageFailed}/> :
      <span className="launchpad-letter">{Array.from(tile.name.trim())[0]?.toUpperCase()}</span>}
  </span>;
}

export function Tile({tile, icon, selected, editing, open, reveal, editCategory, imageFailed}: {
  tile:AppTile; icon?:string|null; selected:boolean; editing:boolean; open:()=>void; reveal:()=>void;
  editCategory:()=>void; imageFailed:()=>void;
}) {
  const drag = useDraggable({id:tile.id, disabled:!editing});
  const drop = useDroppable({id:tile.id, disabled:!editing});
  return <ContextMenu><ContextMenuTrigger asChild>
    <button type="button" {...drag.attributes} {...drag.listeners} aria-disabled={undefined}
      ref={el => {drag.setNodeRef(el); drop.setNodeRef(el);}} className="launchpad-tile"
      data-active={selected || undefined} data-over={drop.isOver && !drag.isDragging || undefined}
      data-dragging={drag.isDragging || undefined} aria-label={tile.name} title={tile.name} onClick={open}>
      <TileArt tile={tile} icon={icon} imageFailed={imageFailed}/>
      <span data-caption className="launchpad-caption">{tile.name}</span>
    </button>
  </ContextMenuTrigger><ContextMenuContent>
    <ContextMenuItem onSelect={open}>打开</ContextMenuItem>
    {tile.app && <ContextMenuItem onSelect={editCategory}>添加到新分类…</ContextMenuItem>}
    {tile.app && tile.app.kind !== 'shell' && <ContextMenuItem onSelect={reveal}>打开所在位置</ContextMenuItem>}
  </ContextMenuContent></ContextMenu>;
}
