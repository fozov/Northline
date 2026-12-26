export type Region = "ru" | "us" | "both";
type Rule = number | ((year: number) => Date);
function weekday(m: number, nth: number, day = 1): Rule {
  return y => {
    const d = new Date(y, m - (nth > 0 ? 1 : 0), nth > 0 ? 1 : 0);
    d.setDate(d.getDate() + (nth > 0 ? (day + 7 - d.getDay()) % 7 + 7*(nth-1) : -(d.getDay()+7-day)%7));
    return d;
  };
}
function easter(east: boolean, offset = 0): Rule {
  return y => {
    const a = y%19, b = Math.floor(y/100), c = y%100;
    if (east) {
      const d = (19*a+15)%30, e = (2*(y%4)+4*(y%7)-d+34)%7;
      return new Date(y,2,22+d+e+b-Math.floor(b/4)-2+offset);
    }
    const h = (19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
    const l = (32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
    return new Date(y,2,22+h+l-7*Math.floor((a+11*h+22*l)/451)+offset);
  };
}
type Entry = {id:string; region:Region; rule:Rule; name:string; days:number; regional:boolean};
const entries: Entry[] = [];
function add(region:Region,id:string,rule:Rule,name:string,days=1,regional=false) {
  entries.push({region,id,rule,name,days,regional});
}
add("both","newyear",101,"Новый год");
add("ru","xmasRu",107,"Рождество Христово");
add("ru","feb23",223,"День защитника Отечества");
add("ru","mar8",308,"Международный женский день");
add("ru","spring",501,"Праздник Весны и Труда");
add("ru","victory",509,"День Победы");
add("ru","russia",612,"День России");
add("ru","unity",1104,"День народного единства");
add("us","mlk",weekday(1,3),"День Мартина Лютера Кинга");
add("us","washington",weekday(2,3),"День рождения Вашингтона");
add("us","memorial",weekday(5,-1),"День поминовения");
add("us","juneteenth",619,"День освобождения");
add("us","july4",704,"День независимости США");
add("us","labor",weekday(9,1),"День труда");
add("us","columbus",weekday(10,2),"День Колумба");
add("us","veterans",1111,"День ветеранов");
add("us","thanks",weekday(11,4,4),"День благодарения");
add("us","christmas",1225,"Рождество в США");
add("ru","pascha",easter(true),"Православная Пасха");
add("us","easter",easter(false),"Пасха");
add("ru","maslenitsa",easter(true,-55),"Масленица",7);
add("ru","oldnew",114,"Старый Новый год");
add("ru","student",125,"Татьянин день");
add("both","valentine",214,"День святого Валентина");
add("us","groundhog",202,"День сурка");
add("us","patrick",317,"День святого Патрика");
add("both","fools",401,"День смеха");
add("ru","space",412,"День космонавтики");
add("both","earth",422,"День Земли");
add("us","cinco",505,"Синко де Майо");
add("us","momUs",weekday(5,2,0),"День матери в США");
add("ru","children",601,"День защиты детей");
add("us","flag",614,"День флага США");
add("us","dadUs",weekday(6,3,0),"День отца в США");
add("ru","youth",weekday(6,-1,6),"День молодёжи");
add("ru","family",708,"День семьи, любви и верности");
add("ru","navy",weekday(7,-1,0),"День ВМФ");
add("ru","flagRu",822,"День флага России");
add("ru","school",901,"День знаний");
add("ru","teacher",1005,"День учителя");
add("ru","dad",weekday(10,3,0),"День отца в России");
add("us","halloween",1031,"Хэллоуин");
add("ru","mom",weekday(11,-1,0),"День матери в России");
add("ru","constitution",1212,"День Конституции России");
add("both","eve",1231,"Канун Нового года");
add("ru","winter",102,"Новогодние каникулы",7);
add("ru","tatar",830,"День Республики Татарстан",1,true);
add("ru","bash",1011,"День Республики Башкортостан",1,true);
add("ru","yakut",427,"День Республики Саха",1,true);
add("ru","spb",527,"День Санкт-Петербурга",1,true);
add("us","texas",302,"День независимости Техаса",1,true);
add("us","patriots",weekday(4,3),"День патриотов • Массачусетс",1,true);
add("us","hawaii",611,"День Камеамеа • Гавайи",1,true);
add("us","alaska",1018,"День Аляски",1,true);
add("us","mardi",easter(false,-47),"Марди Гра • Луизиана",1,true);
export const events = entries;
export const eventById = new Map(events.map(e=>[e.id,e]));
export function start(e:Entry, year:number) {
  return typeof e.rule === "number" ? new Date(year,Math.floor(e.rule/100)-1,e.rule%100) : e.rule(year);
}
export function matches(now:Date, region:Region="both", regional=true) {
  return events.filter(e=>{
    if ((!regional && e.regional) || (region!=="both" && e.region!=="both" && region!==e.region)) return false;
    const d = start(e, now.getFullYear());
    const end = new Date(d); end.setDate(d.getDate()+e.days);
    return now>=d && now<end;
  }).sort((a,b)=>a.days-b.days);
}

let previousKey="",previousId="off";
export function activeOn(now:Date, region:Region, regional:boolean){
  const key=[now.getFullYear(),now.getMonth(),now.getDate(),region,regional].join("/");
  if(key!==previousKey){
    previousId=matches(now,region,regional)[0]?.id??"off";
    previousKey=key;
  }
  return previousId;
}
