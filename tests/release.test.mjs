import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { events, matches, activeOn } from "../src/calendar.ts";
import { uniqueLines, orderedLines, cleanLines } from "../src/lines.ts";
const read = f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");

test("Product versions agree across the desktop and frontend",()=>{
  const v=JSON.parse(read("package.json")).version;
  assert.match(v,/^\d+\.\d+\.\d+$/);
  for(const path of ["package-lock.json","src-tauri/tauri.conf.json"])assert.equal(JSON.parse(read(path)).version,v);
  assert.ok(read("src-tauri/Cargo.toml").includes('version = "'+v+'"'));
  assert.ok(read("src-tauri/Cargo.lock").replaceAll("\r","").includes('name = "northline"\nversion = "'+v+'"'));
});
test("Each calendar entry has a distinct illustrated scene and an English name",()=>{
  const source=read("src/FestivalArt.tsx");
  const names=JSON.parse(read("src/en.json"));
  const seen=new Set();
  for(const e of events){
    const row=source.match(new RegExp("^\\s*"+e.id+":\\[(.+)\\],","m"));
    assert.ok(row,e.id);
    assert.ok(!seen.has(row[1]),e.id);
    seen.add(row[1]);
    assert.match(names[e.name],/^[^А-Яа-яЁё]+$/);
  }
  assert.equal(seen.size,events.length);
});
test("Cached calendar invalidates at midnight, year rollover and filter changes",()=>{
  for(const date of ["2026-08-30","2026-09-01","2026-12-31","2027-01-01","2027-01-07","2027-01-09"]){
    for(const region of ["ru","us","both"])for(const local of [false,true]){
      const d=new Date(date+"T00:00:00");
      const expected=matches(d,region,local)[0]?.id??"off";
      assert.equal(activeOn(d,region,local),expected);
      d.setHours(23,59,59);
      assert.equal(activeOn(d,region,local),expected);
    }
  }
});
test("Line operations preserve Windows endings, natural ordering and Unicode",()=>{
  assert.equal(uniqueLines("Я\r\n🌱\r\nЯ\r\n"),"Я\r\n🌱\r\n");
  assert.equal(orderedLines("A10\nA2\nA1","en-US"),"A1\nA2\nA10");
  assert.equal(orderedLines("Юг\nАзбука\nВетер","ru-RU"),"Азбука\nВетер\nЮг");
  assert.equal(cleanLines("a\n \n\t\nb"),"a\nb");
  assert.equal(uniqueLines(""),"");
});
