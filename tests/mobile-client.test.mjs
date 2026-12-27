import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../src-tauri/src/remote.rs', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]+?)<\/script>/)[1];
const flush = () => new Promise(resolve => setImmediate(resolve));

function client(ok = true) {
  const calls = [];
  const nodes = Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(([,id]) =>
    [id, { classList: {add(){}, remove(){}}, addEventListener(event, fn){this[event]=fn},
      getBoundingClientRect: () => ({left:10, top:20, width:200, height:100}) }]));
  const context = {
    document: {getElementById: id => nodes[id]},
    setInterval(){}, setTimeout(){},
    URL: {createObjectURL: () => 'blob:frame'},
    fetch: async (url, opts) => {
      calls.push({url, ...opts});
      return {ok, blob: async () => ({}), json: async () => ({
        ok, load:{cpu:.25, memory:.5}, volume:{level:.3}, battery:{present:true,percent:87}
      })};
    }
  };
  vm.runInNewContext(script,context);
  nodes.pinIn.value = '1234';
  return {context,calls,nodes};
}

test('Rejected pairing keeps the client on the login screen', async () => {
  const {context,calls,nodes} = client(false);
  context.login();
  await flush();
  assert.deepEqual(calls.map(c=>c.url), ['/api/auth']);
  assert.ok(nodes.pinErr.textContent);
});

test('Paired client renders the screen and Windows status', async () => {
  const {context,calls,nodes} = client();
  context.login();
  await flush();
  assert.equal(nodes.scr.src,'blob:frame');
  assert.equal(nodes.stats.textContent,'CPU 25% · RAM 50% · 87%');
  assert.equal(nodes.volv.textContent,'30%');
  for(const c of calls.slice(1)) {
    assert.equal(c.headers['X-Northline-Pin'],'1234');
    assert.ok(!c.url.includes('1234'));
  }
});

test('Touch coordinates and Unicode text use the expected payloads', async () => {
  const {context,calls,nodes} = client();
  context.login();
  await flush();
  nodes.scr.click({clientX:110,clientY:45});
  nodes.txt.value='Привет 🌍';
  context.sendTxt();
  assert.deepEqual(JSON.parse(calls.at(-2).body),{action:'click',x:.5,y:.25,btn:'left'});
  assert.deepEqual(JSON.parse(calls.at(-1).body),{action:'text',text:'Привет 🌍'});
});
