import type { DesktopEntry, LaunchpadCategory } from '@/types';
import { matchesNameInitials } from '@/lib/nameInitials';
import { aumidTables, browserStems, folderHintTables, nameRuleTables, pwaRuleTables, stemTables } from './rules';

export const presets = [
  ['office', '办公效率'], ['dev', '开发工具'], ['web', '浏览与网络'],
  ['social', '社交通讯'], ['media', '影音娱乐'], ['system', '系统工具'],
] as const;
export const systemFolder = 'folder:windows';
export type Preset = typeof presets[number][0];
type RuleTable = Partial<Record<Preset, string[]>>;
function escapePattern(s: string) { return s.replace(/[.*+?^$|(){}[\]\\]/g, '\\$&'); }

// Preserve Atrium's word boundaries, while Chinese naming hints can match substrings.
function compile(table: RuleTable, appId = false) {
  return (Object.entries(table) as [Preset, string[]][]).map(([id, terms]) => {
    const patterns = terms.map(term => {
      const t = escapePattern(term);
      if (appId) return '(?:^|[._!\\\\/ -])' + t + (/[._!\\/ -]$/.test(term) ? '' : '(?=$|[._!\\\\/ \\d-])');
      return /[^\x00-\x7f]/.test(term) ? t : '(?:^|[^\\p{L}\\p{N}])' + t + '(?=$|[^\\p{L}\\p{N}])';
    });
    return { id, pattern: new RegExp(patterns.join('|'), 'iu') };
  });
}
const names = compile(nameRuleTables), dirs = compile(folderHintTables);
const aumids = compile(aumidTables, true), webApps = compile(pwaRuleTables);
const stems = new Map<string, Preset>();
for (const [id, terms] of Object.entries(stemTables)) {
  for (const term of terms) if (!stems.has(term)) stems.set(term, id as Preset);
}
const match = (table: typeof names, text: string) => table.find(rule => rule.pattern.test(text))?.id;
const systemApp = (app: DesktopEntry) =>
  /\\windows\\(system32|syswow64|systemapps|immersivecontrolpanel)\\/i.test(app.target) ||
  /^shell:appsfolder\\(?:microsoft\.windows[._a-z]|windows\.(?:immersivecontrolpanel|printdialog)|microsoft\.sechealthui)/i.test(app.target);

export function classify(app: DesktopEntry): Preset | undefined {
  const target = app.target.toLowerCase();
  const stem = target.match(/(?:^|[\\/])([^\\/]+)\.exe$/)?.[1];
  const appId = target.startsWith('shell:appsfolder\\') ? target.slice(17) : '';
  if ((stem?.endsWith('_proxy') && browserStems.has(stem)) || /[._]crx_/.test(appId))
    return match(webApps, app.name) ?? match(names, app.name) ?? 'web';
  const directory = (p: string) => p.replace(/[\\/][^\\/]*$/, '').replace(/^.*\\start menu\\programs\\?/i, '')
    .replace(/^.*\\users\\[^\\]+\\(?:appdata\\(?:local|roaming)\\)?/i, '');
  return (stem && stems.get(stem)) || (appId && match(aumids, appId)) ||
    match(dirs, directory(app.path) + ' ' + directory(app.target)) || match(names, app.name) ||
    (systemApp(app) || /^microsoft\./i.test(appId) ? 'system' : undefined);
}

export interface AppTile { id: string; name: string; app?: DesktopEntry; preset?: Preset; system?: boolean }
export function catalog(entries: DesktopEntry[]): AppTile[] {
  const seen = new Set<string>();
  return entries.filter(app => {
    const key = app.path.toLowerCase();
    if (!key || app.isHidden || !app.isApplication || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(app => ({ id: app.id, name: app.name, app, preset: classify(app), system: systemApp(app) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', {numeric:true}) || a.id.localeCompare(b.id));
}

export function tilesFor(apps: AppTile[], scope: string, query: string, custom: LaunchpadCategory[], order: string[]): AppTile[] {
  const needle = query.trim().toLowerCase();
  const members = new Set(custom.find(c => c.id === scope)?.appIds);
  let tiles = apps.filter(tile => {
    if (scope === systemFolder) return tile.system;
    if (scope.startsWith('custom:')) return members.has(tile.id);
    return scope === 'all' || scope === tile.preset;
  });
  if (needle) tiles = tiles.filter(t => t.name.toLowerCase().includes(needle) || matchesNameInitials(t.name, needle));
  else if (scope === 'all' && tiles.some(t => t.system)) {
    tiles = [...tiles.filter(t => !t.system), { id: systemFolder, name: '系统应用' }];
  }
  const weights = new Map(order.map((id, index) => [id, index]));
  return tiles.sort((a,b) => (weights.get(a.id) ?? Infinity) - (weights.get(b.id) ?? Infinity));
}

// Atrium's ComputeLaunchpadGrid uses logical pixels, independent of Windows display scaling.
export function launchpadGrid(w: number, h: number, fullscreen: boolean) {
  const large = fullscreen || (w >= 1200 && h >= 720);
  const cols = large ? 7 : w >= 900 && h >= 540 ? 6 : w < 540 ? 3 : 5;
  const rows = large ? 5 : h < 440 ? 3 : 4;
  const icon = fullscreen ? Math.min(104, Math.max(64, Math.min(w / 7 * .42, (h - 294) / 5 * .6))) : large ? 64 : cols === 6 ? 56 : 52;
  return { cols, rows, size: cols * rows, icon };
}

export function moveSelection(active: number, page: number, dx: number, dy: number, count: number, cols: number, rows: number) {
  if (!count) return -1;
  const size = cols * rows, first = page * size;
  if (active < first || active >= Math.min(count, first + size)) return dx < 0 || dy < 0 ? Math.min(count, first + size) - 1 : first;
  let row = Math.floor((active - first) / cols);
  let col = (active - first) % cols + dx;
  row = Math.min(rows - 1, Math.max(0, row + dy));
  if (col >= cols && first + size < count) { page++; col = 0; }
  else if (col < 0 && page > 0) { page--; col = cols - 1; }
  return Math.min(count - 1, page * size + row * cols + Math.max(0, Math.min(cols - 1, col)));
}
