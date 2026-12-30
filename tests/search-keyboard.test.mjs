import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
const source = readFileSync('src/features/SearchPanel.tsx','utf8');
const ast=ts.createSourceFile('SearchPanel.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let handler;
function visit(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==='onKey')handler=node;ts.forEachChild(node,visit)}
visit(ast);assert.ok(handler,'Test the production keyboard handler');
const code=ts.transpile(handler.getText(ast),{target:ts.ScriptTarget.ES2022});
const quickSource=readFileSync('src/lib/desktopQuick.ts','utf8');
const quickAst=ts.createSourceFile('desktopQuick.ts',quickSource,ts.ScriptTarget.Latest,true);
const step=quickAst.statements.find(node=>node.name?.text==='desktopQuickStep').getText(quickAst).replace(/^export /,'');
function setup(){const calls=[];const c=vm.createContext({keyboardSelection:{current:false},cards:false,query:'',input:{current:null},grid:{current:null},results:[{id:'a'},{id:'b'}],active:0,visibleCount:24,onClose:()=>calls.push('close'),open:entry=>calls.push(entry.id)});c.setActive=value=>{c.active=value};c.setVisibleCount=value=>{c.visibleCount=typeof value==='function'?value(c.visibleCount):value};vm.runInContext(ts.transpile(step,{target:ts.ScriptTarget.ES2022})+'\n'+code,c);return {c,calls};}
function key(key,patch={}){return {key,nativeEvent:{isComposing:false},keyCode:0,preventDefault(){},target:{closest:()=>false},...patch};}
test('Chinese IME candidate navigation and confirmation never control search',()=>{
  for(const k of ['Enter','Escape','ArrowDown','ArrowUp'])for(const composition of [{nativeEvent:{isComposing:true}},{keyCode:229}]){
    const {c,calls}=setup();c.onKey(key(k,composition));assert.deepEqual(calls,[]);assert.equal(c.active,0);
  }
});
test('Enter opens the selected result and Escape closes outside composition',()=>{
  const {c,calls}=setup();c.onKey(key('Enter'));c.onKey(key('Escape'));assert.deepEqual(calls,['a','close']);
});
test('arrow keys clamp selection, expand visible rows and leave focused controls alone',()=>{
  const {c}=setup();c.visibleCount=1;c.onKey(key('ArrowDown'));assert.equal(c.active,1);assert.equal(c.visibleCount,2);
  c.onKey(key('ArrowDown'));assert.equal(c.active,1);
  c.onKey(key('ArrowUp',{target:{closest:()=>true}}));assert.equal(c.active,1);
  c.onKey(key('ArrowUp'));c.onKey(key('ArrowUp'));assert.equal(c.active,0);
});

test('cards move by the rendered column count and preserve a nonempty search caret', () => {
  const {c} = setup();
  c.cards = true;
  c.results = Array.from({length: 30}, (_, id) => ({id}));
  c.grid.current = {};
  c.getComputedStyle = () => ({gridTemplateColumns:'160px 160px 160px 160px'});
  c.onKey(key('ArrowDown'));
  assert.equal(c.active, 4);
  c.onKey(key('ArrowRight'));
  assert.equal(c.active, 5);
  c.query = '工作';
  c.input.current = {closest: () => null};
  c.onKey(key('ArrowLeft', {target:c.input.current}));
  assert.equal(c.active, 5);
});
