import { tr, locale } from "./i18n";
import { useState, useEffect, memo } from "react";
import { events, eventById, matches, start } from "./calendar";
import type { Settings } from "./defaults";
import "./celebrations.css";
import { FestivalArt, scenes } from "./FestivalArt";

export function useCalendarDate(){
  const [day,setDay]=useState(()=>new Date());
  useEffect(()=>{
    const refresh=()=>setDay(new Date());
    const timer=setInterval(refresh,60000);
    window.addEventListener("focus",refresh);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",refresh)};
  },[]);
  return day;
}
export function useGentleMotion(enabled:boolean){
  const [reduce,setReduce]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(()=>{
    const mq=matchMedia("(prefers-reduced-motion: reduce)");
    const change=()=>setReduce(mq.matches);
    mq.addEventListener("change",change);
    return ()=>mq.removeEventListener("change",change);
  },[]);
  return enabled && !reduce;
}
export const Celebration=memo(function Celebration({id,motion,strength,kind}:{id:string;motion:boolean;strength:number;kind:"island"|"settings"|"preview"}){
  if(!scenes[id])return null;
  const [style,,Accent,a,b,c]=scenes[id];
  const small=kind==="island";
  return <div aria-hidden="true" className={"festival "+kind+" "+style+(motion?" moving":"")} style={{"--fa":a,"--fb":b,"--fc":c,opacity:strength/100} as React.CSSProperties}>
    <div className="festival-edge"/>
    <div className="festival-crest"><FestivalArt id={id} small={small}/></div>
    {!small && <div className="festival-orbit"><Accent size={17} color={b}/><Accent size={11} color={a}/></div>}
    {Array.from({length:small?7:13},(_,i)=>
      <i key={i} style={{left:(i*37+7)%97+"%",top:small?(i%2?"0":"calc(100% - 4px)"):(i*19+5)%91+"%",animationDelay:-i*.71+"s",background:i%2?a:b}}/>)}
  </div>
});
export function Surprise({id}:{id:string}){
  const bats=id==="halloween";
  if(!bats&&!["newyear","eve","winter"].includes(id))return null;
  return <div aria-hidden="true" className={"holiday-show "+(bats?"bats":"confetti")}>
    {Array.from({length:bats?6:23},(_,i)=><svg key={i} viewBox="0 0 32 20" style={{left:((i*41+5)%91)+"%",animationDelay:(i%7)*.09+"s",color:bats?"#272037":["#ffaf58","#ffe88e","#f693b9","#81ebce"][i%4]}}>
      {bats?<path stroke="#ce9dff" strokeWidth="1.3" fill="currentColor" d="M1 3Q8 1 13 9L14 5L16 8L18 5L19 9Q24 1 31 3L28 10L24 9L23 14L18 13L16 18L14 13L9 14L8 9L4 10Z"/>:
      <path d="M16 0L19 7L27 10L19 13L16 20L13 13L5 10L13 7Z" fill="currentColor"/>}
    </svg>)}
  </div>;
}
export function HolidayPanel({s,set,day}:{s:Settings;set:(p:Partial<Settings>)=>void;day:Date}){
  const [replay,setReplay]=useState(0);
  const region=s.holidayRegion;
  const today=matches(day,region,s.holidayRegional);
  const list=events.filter(e=>(s.holidayRegional||!e.regional)&&(region==="both"||e.region==="both"||region===e.region));
  const [choice,choose]=useState(s.holidayMode!=="off"?s.holidayMode:today[0]?.id||"");
  useEffect(()=>{ if(s.holidayMode !== "off") choose(s.holidayMode); },[s.holidayMode]);
  const year=day.getFullYear();
  const next=list.map(e=>({e,d:start(e,year)})).map(({e,d})=>({e,d:d<new Date(year,day.getMonth(),day.getDate())?start(e,year+1):d})).sort((a,b)=>+a.d-+b.d);
  const e=list.find(x=>x.id===choice)||today[0]||next[0].e;
  const motion=useGentleMotion(s.holidayMotion);
  return <section className="holiday-panel">
    <div className="holiday-preview">
      {replay>0 && motion && <Surprise key={replay} id={e.id}/>}
      <Celebration id={e.id} kind="preview" motion={motion} strength={s.holidayStrength}/>
      <div style={{position:"relative"}}><small>{tr("ПРЕДПРОСМОТР ·")} {e.region==="both"?tr("РОССИЯ И США"):e.region==="ru"?tr("РОССИЯ"):tr("США")}</small>
      <h3>{tr(e.name)}</h3>
      <span>{next.find(x=>x.e===e)?.d.toLocaleDateString(locale,{day:"numeric",month:"long",year:"numeric"})}{e.days>1?tr(" · 7 дней"):""}</span></div>
    </div>
    <div className="holiday-options">
      <select aria-label={tr("Страны календаря")} className="field" value={region} onChange={ev=>set({holidayRegion:ev.target.value as Settings["holidayRegion"]})}>
        <option value="both">{tr("Россия и США")}</option><option value="ru">{tr("Россия")}</option><option value="us">{tr("США")}</option>
      </select>
      <select aria-label={tr("Предпросмотр праздника")} className="field" value={e.id} onChange={ev=>choose(ev.target.value)}>
        {next.map(({e,d})=><option key={e.id} value={e.id}>{d.toLocaleDateString(locale,{day:"2-digit",month:"2-digit"})} · {tr(e.name)}</option>)}
      </select>
    </div>
    <p aria-live="polite">{tr("Сегодня ·")} {today.map(t=>tr(t.name)).join(" / ")||tr("нет праздников")} {today.length>1&&tr(" · Автоматически выбран первый")}</p>
    <div className="holiday-options">
      <button onClick={()=>set({holidaySchedule:"manual",holidayMode:e.id,settingsFestiveSchedule:"manual",settingsFestive:e.id})}>{tr("Применить везде")}</button>
      <button onClick={()=>set({holidaySchedule:"auto",settingsFestiveSchedule:"auto"})}>{tr("По календарю")}</button>
      <button onClick={()=>set({holidaySchedule:"off",settingsFestiveSchedule:"off",garland:"off"})}>{tr("Отключить всё")}</button>
    </div>
    <div className="holiday-options">
      <label><input type="checkbox" checked={s.holidayRegional} onChange={ev=>set({holidayRegional:ev.target.checked})}/> {tr("Региональные даты")}</label>
      <label><input type="checkbox" checked={s.holidaySurprises} onChange={ev=>set({holidaySurprises:ev.target.checked})}/> {tr("Сюрпризы при раскрытии")}</label>
      {motion && ["halloween","newyear","eve","winter"].includes(e.id)&&<button onClick={()=>setReplay(n=>n+1)}>{tr("Показать сюрприз")}</button>}
      <label><input type="checkbox" checked={s.holidayMotion} onChange={ev=>set({holidayMotion:ev.target.checked})}/> {tr("Анимация")}</label>
      <label>{tr("Яркость")} {s.holidayStrength}% <input type="range" min="10" max="100" value={s.holidayStrength} onChange={ev=>set({holidayStrength:+ev.target.value})}/></label>
    </div>
  </section>
}
