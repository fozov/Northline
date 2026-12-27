import {useState} from "react";
import {tr,locale} from "../i18n";
import {DEFAULTS, type Settings} from "../defaults";
import {TABS} from "../island/Expanded";
import {Celebration,useGentleMotion} from "../Celebrations";
import {resolveHoliday} from "../holiday";

type Props={s:Settings;set:(patch:Partial<Settings>)=>void};
// Only appearance and behavior belong to profiles. Never store accounts, keys or chat data.
const fields = ("theme islandColor style skin borderGlow glassSheen islandScale accentColor fontFamily animSpeed cornerRadius reduceGlow holidayRegion holidayRegional holidayMotion holidayStrength holidaySurprises garlandSpeed garlandColor garlandSpacing holidaySchedule holidayMode settingsFestiveSchedule settingsFestive snowFall snowCap snowAmount snowScreen garland garlandStyle character characterMusic characterSize liquidWith monitor offsetX underTaskbar opacityIdle opacityOpen opacityThrough through hoverOpen hoverDelayMs collapseDelayMs cardTime hideInFullscreen autoHide autoHideMusic moduleMedia moduleShelf moduleLauncher moduleWeather moduleControls homeHidden tabsHidden tabOrder clickTab showClock clockSeconds clockFormat showBattery showVolume showLayout showCaps mediaPill homePlayer").split(" ");
export function profile(s:Settings):Partial<Settings>{
  return Object.fromEntries(fields.filter(k=>Object.hasOwn(s,k)).map(k=>[k,s[k as keyof Settings]]));
}
export function Profiles({s,set}:Props){
  const [name,update]=useState("");
  const id=resolveHoliday(s.holidaySchedule,s.holidayMode,new Date(),s.holidayRegion,s.holidayRegional);
  const motion=useGentleMotion(s.holidayMotion && s.animSpeed!=="off");
  const save=()=>{
    const title=name.trim();
    if(!title)return;
    set({visualProfiles:[...s.visualProfiles.filter(p=>p.name!==title),{name:title,values:profile(s)}]});
    update("");
  };
  return <>
    <div className="flex items-center justify-center h-24 bg-slate-500/20 rounded-xl overflow-hidden">
      <div className={"island-surface relative flex gap-6 justify-between px-5 items-center h-11 skin-"+s.skin}
        style={{color:s.skin==="oled"?(s.theme==="light"?"#192232":"#fff"):undefined,background:s.islandColor||"var(--island)",opacity:s.opacityIdle/100,borderRadius:s.cornerRadius,borderTopLeftRadius:s.style==="notch"?0:s.cornerRadius,borderTopRightRadius:s.style==="notch"?0:s.cornerRadius,transform:"scale("+s.islandScale/100+")"}}>
        <span style={{color:s.accentColor||"#93b5ff"}}>● ●</span>
        <span>{new Date().toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit"})}</span>
        <Celebration id={id} kind="island" motion={motion} strength={s.holidayStrength}/>
      </div>
    </div>
    <div className="flex gap-2 items-center text-xs flex-wrap">
      <input className="field flex-1 min-w-0" maxLength={40} placeholder={tr("Имя профиля")} value={name} onChange={e=>update(e.target.value)}/>
      <button className="tile-btn p-2 disabled:opacity-50" disabled={!name.trim()} onClick={save}>{s.visualProfiles.some(p=>p.name===name.trim())?tr("Обновить"):tr("Сохранить")}</button>
    </div>
    {s.visualProfiles.map((p,i)=><div className="flex gap-2 items-center text-xs" key={p.name}>
      <button className="tile-btn p-2 truncate flex-1" title={p.name} onClick={()=>set(profile(p.values as Settings))}>{p.name}</button>
      <button className="text-danger" onClick={()=>set({visualProfiles:s.visualProfiles.filter((_,j)=>j!==i)})}>{tr("Удалить")}</button>
    </div>)}
  </>
}
export function WidgetOrder({s,set}:Props){
  const order=[...new Set([...s.tabOrder,...TABS.map(t=>t.id)])].filter(id=>TABS.some(t=>t.id===id));
  const move=(i:number,delta:number)=>{
    const ids=[...order];ids.splice(i+delta,0,...ids.splice(i,1));set({tabOrder:ids});
  };
  return <section className="grid gap-3 text-[13px] mt-4">
    <label className="flex items-center justify-between gap-2 flex-wrap">{tr("Открывать по клику")}
      <select className="field" value={s.clickTab} onChange={e=>set({clickTab:e.target.value})}>
        <option value="">{tr("Последняя вкладка")}</option>
        {TABS.filter(t=>!s.tabsHidden.includes(t.id)&&(!t.module||s[t.module as keyof Settings]!==false)).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>
    <strong>{tr("Виджеты главной")}</strong>
    <div className="flex flex-wrap gap-3">{[["player",tr("Плеер")],["volume",tr("Громкость")],["tools",tr("Инструменты")],["launcher",tr("Лаунчер")]].map(([id,title])=>
      <label key={id}><input type="checkbox" checked={!s.homeHidden.includes(id)} onChange={ev=>set({homeHidden:ev.target.checked?s.homeHidden.filter(x=>x!==id):[...s.homeHidden,id]})}/> {title}</label>)}</div>
    <strong>{tr("Видимые вкладки")}</strong>
    {order.map((id,i)=>{
      const tab=TABS.find(t=>t.id===id)!;
      return <div key={id} className="flex items-center gap-2">
        <label className="flex-1"><input type="checkbox" disabled={id==="home"} checked={!s.tabsHidden.includes(id)} onChange={ev=>set({tabsHidden:ev.target.checked?s.tabsHidden.filter(x=>x!==id):[...s.tabsHidden,id],clickTab:s.clickTab===id?"":s.clickTab})}/> {tab.name}</label>
        {[-1,1].map(d=><button key={d} disabled={!order[i+d]} title={(d===-1?tr("Выше"):tr("Ниже"))+" · "+tab.name} onClick={()=>move(i,d)} className="tile-btn w-8 h-8 disabled:opacity-30">{d===-1?"↑":"↓"}</button>)}
      </div>
    })}
  </section>
}
