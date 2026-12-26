import { tr, locale } from "./i18n";
import { events, eventById, activeOn, start, type Region } from "./calendar";
export type HolidayId = string;
export const HOLIDAYS = [{id:"off",name:tr("Выключен"),dates:""}, ...events.map(e=>({
  id:e.id, name:tr(e.name), dates:start(e,new Date().getFullYear()).toLocaleDateString(locale,{month:"short",day:"numeric"})
}))];
export function isDateInRange(now: Date, from: string, to: string) {
  const n = (now.getMonth()+1)*100+now.getDate();
  const a = Number(from.replace("-","")), b = Number(to.replace("-",""));
  return a>b ? n>=a || n<=b : n>=a && n<=b;
}
export function resolveHoliday(schedule:"auto"|"off"|"manual"|undefined, manual:string|undefined, now=new Date(), region:Region="both", regional=true) {
  if (schedule==="auto") return activeOn(now,region,regional);
  return schedule!=="off" && manual && eventById.has(manual) ? manual : "off";
}
