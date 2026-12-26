import english from "./en.json";
const key = "northline.language";
export const language = typeof localStorage !== "undefined" && localStorage.getItem(key)==="en" ? "en" : "ru";
export const locale = language==="en" ? "en-US" : "ru-RU";
export function tr(value:string) {
  if(language!=="en") return value;
  const source=value.trim().replace(/\s+/g," ");
  const result=(english as Record<string,string>)[source];
  return typeof result==="string" ? value.replace(value.trim(),()=>result) : value;
}
export function syncLanguage(value: unknown) {
  if ((value==="en" || value==="ru") && value!==language) {
    localStorage.setItem(key,value);
    location.reload();
  }
}
if(typeof document!=="undefined"){
  document.documentElement.lang=language;
  window.addEventListener("storage",e=>{ if(e.key===key) syncLanguage(e.newValue); });
}
