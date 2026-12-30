import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const context = vm.createContext({ TextDecoder });
for (const path of ['src/lib/nameInitials.ts', 'src/features/launchpad/rules.ts', 'src/features/launchpad/model.ts']) {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const declarations = source.statements.filter(node => !ts.isImportDeclaration(node));
  const code = declarations.map(node => node.getText(source).replace(/^export /, '')).join('\n');
  vm.runInContext(ts.transpile(code, {target: ts.ScriptTarget.ES2022}), context);
}

function app(name, target = name + '.lnk') {
  return {id:name, name, path:'C:\\Start Menu\\Programs\\' + name + '.lnk', target, isApplication:true};
}
const windows = app('计算器', 'shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App');

test('Launchpad classifies programs, sites and native Windows apps without matching incidental fragments', () => {
  assert.equal(context.classify(app('浏览器', 'C:\\Programs\\chrome.exe')), 'web');
  assert.equal(context.classify(app('微信')), 'social');
  assert.equal(context.classify(app('Excel')), 'office');
  assert.equal(context.classify(app('GitHub', 'C:\\Edge\\msedge_proxy.exe')), 'dev');
  assert.equal(context.classify(windows), 'system');
  assert.equal(context.classify(app('Softcursorium')), undefined);
});

test('All apps groups Windows utilities and still finds them and pinyin initials directly', () => {
  const wechat = app('微信');
  const apps = context.catalog([wechat, {...wechat, path:wechat.path.toUpperCase()}, windows, {...app('隐藏'), isHidden:true}]);
  const names = (scope, query) => Array.from(context.tilesFor(apps, scope, query, [], []), t => t.name);
  assert.deepEqual(names('all',''), ['微信','系统应用']);
  assert.deepEqual(names('all','jsq'), ['计算器']);
  assert.deepEqual(names('social','wx'), ['微信']);
  assert.deepEqual(names('folder:windows',''), ['计算器']);
});

test('custom membership and manual order survive new and missing applications', () => {
  const apps = context.catalog(['Excel','OneNote','PowerPoint','Word'].map(n => app(n)));
  const groups = [{id:'custom:work', name:'工作', appIds:['Word','Missing','Excel','OneNote']}];
  const tiles = context.tilesFor(apps, 'custom:work', '', groups, ['Word','Missing','Excel']);
  assert.deepEqual(Array.from(tiles, t => t.id), ['Word','Excel','OneNote']);
});

test('keyboard paging follows logical grid rows and clamps the incomplete last page', () => {
  assert.equal(context.launchpadGrid(1000,660,false).size, 24);
  assert.equal(context.launchpadGrid(640,450,false).size, 20);
  assert.equal(context.launchpadGrid(400,400,false).size, 9);
  assert.equal(context.launchpadGrid(1600,900,true).size, 35);
  assert.equal(context.moveSelection(5,0,1,0,25,6,4), 24);
  assert.equal(context.moveSelection(24,1,-1,0,25,6,4), 5);
  assert.equal(context.moveSelection(24,1,0,1,25,6,4), 24);
  assert.equal(context.moveSelection(-1,0,1,0,0,6,4), -1);
});
