import { memo } from "react";
import {
  TreePine, Star, Church, Shield, Flower2, Sprout, Medal, Flag, Handshake, Bird, Landmark,
  Flame, Sunrise, Sparkles, Hammer, Sailboat, Award, Wheat, Gift, Egg, Rabbit, Sun, Clock3,
  GraduationCap, Heart, Squirrel, Clover, Drama, Rocket, Earth, Guitar, Rose as Bouquet, Balloon, Fish,
  Headphones, Flower, Anchor, Bell, BookOpen, Compass, Moon, ScrollText, PartyPopper, Snowflake,
  Castle, MountainSnow, Gem, Ship, TentTree, Drum, Palmtree, Trees, Crown, Ribbon, Leaf,
  Music, Feather, Pencil, Waves, Cloud, Orbit, Telescope, Bike, Shell,
  Coffee as Mug, type LucideIcon
} from "lucide-react";

type Style="forest"|"dawn"|"garden"|"banner"|"night"|"harbor"|"harvest"|"sky";
type Scene=[Style,LucideIcon,LucideIcon,string,string,string];
export const scenes:Record<string,Scene>={
  newyear:["forest",TreePine,Star,"#70f2bc","#ffdd8a","#005949"],
  xmasRu:["night",Church,Star,"#ffe6a1","#b5deff","#27447b"],
  feb23:["banner",Shield,Star,"#ddeb99","#ffd18b","#38513c"],
  mar8:["garden",Flower2,Heart,"#ff9fc4","#ffeaac","#862f65"],
  spring:["garden",Sprout,Sun,"#b5ef7e","#f9da78","#246040"],
  victory:["dawn",Medal,Flame,"#ff8876","#ffda83","#8c2823"],
  russia:["banner",Flag,Bird,"#93caff","#ff847e","#22499c"],
  unity:["banner",Handshake,Flag,"#ffe7be","#97d3ff","#3c4280"],
  mlk:["dawn",Bird,Landmark,"#c6ebff","#ffe4af","#345784"],
  washington:["banner",Landmark,Star,"#fbdc99","#a6cfff","#493e64"],
  memorial:["garden",Flame,Flower,"#ff887c","#fdd197","#782f40"],
  juneteenth:["dawn",Sunrise,Star,"#ffe07d","#8de4ba","#22644c"],
  july4:["sky",Sparkles,Flag,"#ff948c","#b2daff","#2448a1"],
  labor:["banner",Hammer,Wheat,"#ffd184","#9fd9ff","#795128"],
  columbus:["harbor",Sailboat,Compass,"#83e3f7","#ffe3ae","#18527c"],
  veterans:["banner",Award,Flag,"#ffd993","#b8dcff","#34397c"],
  thanks:["harvest",Wheat,Leaf,"#ffc971","#ff9270","#883b1d"],
  christmas:["forest",Gift,Bell,"#ff8c91","#b4ffca","#126047"],
  pascha:["garden",Egg,Church,"#ffd376","#ff9f91","#822c44"],
  easter:["garden",Rabbit,Egg,"#fac2ff","#a9f3c9","#674080"],
  maslenitsa:["dawn",Sun,Wheat,"#ffe175","#ff905e","#ac4920"],
  oldnew:["forest",Clock3,TreePine,"#a4d5fb","#ffe7a6","#204875"],
  student:["sky",GraduationCap,BookOpen,"#92e2ff","#fac78e","#243a76"],
  valentine:["garden",Heart,Ribbon,"#ff92ab","#ffe5dd","#9b2751"],
  groundhog:["forest",Squirrel,Cloud,"#ffd1a0","#b1e8bb","#436043"],
  patrick:["garden",Clover,Star,"#7bf0ac","#ffda79","#146342"],
  fools:["sky",Drama,PartyPopper,"#ffe177","#fd9ce9","#863369"],
  space:["night",Rocket,Orbit,"#d9b8ff","#80ebff","#472186"],
  earth:["harbor",Earth,Sprout,"#98e6ff","#8dffbb","#156368"],
  cinco:["banner",Guitar,Music,"#ffb975","#8bffd9","#11624c"],
  momUs:["garden",Bouquet,Heart,"#ffb2da","#e5ffac","#94395f"],
  children:["sky",Balloon,Bike,"#ffb9cf","#acdcff","#414aa6"],
  flag:["banner",Flag,Star,"#ff9997","#98d8ff","#2a407b"],
  dadUs:["harbor",Fish,TentTree,"#98ebeb","#ffd79e","#235579"],
  youth:["sky",Headphones,Music,"#b6adff","#84f9f4","#543599"],
  family:["garden",Flower,Sun,"#fff4c2","#ffc172","#99662a"],
  navy:["harbor",Anchor,Waves,"#a9f3ff","#ffd681","#154673"],
  flagRu:["banner",Flag,Landmark,"#95ccff","#ff9a9a","#3c478b"],
  school:["harvest",Bell,Pencil,"#ffdf84","#e7ae89","#835126"],
  teacher:["harvest",BookOpen,Feather,"#ffd7a3","#b2f6d3","#33634e"],
  dad:["forest",Compass,Mug,"#94d4ff","#fbcca7","#2a5271"],
  halloween:["night",Moon,Star,"#ff9c40","#cf9aff","#5b2689"],
  mom:["garden",Flower2,Ribbon,"#ff97bc","#f4e3b2","#823653"],
  constitution:["banner",ScrollText,Feather,"#ffdfa1","#a8ccff","#3e4689"],
  eve:["sky",PartyPopper,Clock3,"#aeedff","#ffc577","#563394"],
  winter:["forest",Snowflake,Trees,"#bce9ff","#cddaff","#246398"],
  tatar:["garden",Castle,Flower2,"#8ff5c2","#ffada4","#196146"],
  bash:["garden",Flower,Music,"#bbe9a5","#ffea8b","#336045"],
  yakut:["dawn",Gem,Snowflake,"#a4e7ff","#e1d7ff","#22569f"],
  spb:["harbor",Ship,Anchor,"#a9dbff","#ffe6ad","#714264"],
  texas:["dawn",Star,TentTree,"#ffcc7b","#c2e9ff","#824339"],
  patriots:["banner",Drum,Landmark,"#ff9586","#9ad4ff","#60334b"],
  hawaii:["harbor",Palmtree,Shell,"#9ff6c7","#ffc3a0","#12636d"],
  alaska:["forest",MountainSnow,Telescope,"#a5eaff","#e6deff","#304779"],
  mardi:["night",Crown,Drama,"#fcd567","#8cffce","#623694"],
};
function landscape(style:Style){
  switch(style){
    case "forest":return "M0 64L9 48H5L14 32L23 48H19L28 63L42 52L57 62L69 48L78 62L87 41H83L92 26L100 44V80H0Z";
    case "harbor":return "M0 52Q12 40 24 52T48 52T72 52T96 52L100 52V80H0ZM0 62Q12 51 24 62T48 62T72 62T96 62";
    case "garden":return "M0 70Q0 42 21 41Q20 57 9 59Q16 48 32 52Q26 67 40 67H65Q71 45 93 47L79 59Q99 45 100 59V80H0Z";
    case "night":return "M0 62L8 62V46L13 34L19 46V58L30 53V64H72V54L84 59V46L92 39L100 46V80H0Z";
    case "dawn":return "M0 66L19 45L33 58L43 50L60 57L77 39L100 64V80H0Z";
    case "banner":return "M0 42L24 50L18 75L0 69L8 57ZM100 42L76 50L82 75L100 69L92 57Z";
    case "harvest":return "M0 54Q19 37 50 61Q84 36 100 57V80H0ZM5 70Q29 55 43 71M62 64Q80 48 97 63";
    case "sky":return "M0 55Q10 41 18 53Q25 37 36 55L63 58Q74 37 88 53Q93 46 100 53V80H0Z";
  }
}
export const FestivalArt=memo(function FestivalArt({id,small=false}:{id:string;small?:boolean}){
  const scene=scenes[id];
  if(!scene)return null;
  const [style,Symbol,Accent,a,b,c]=scene;
  return <svg viewBox={small?"19 8 62 62":"0 0 100 80"} width="100%" height="100%" aria-hidden="true">
    {!small&&<>
      <circle cx="50" cy="39" r="37" fill={c} stroke={a} strokeOpacity=".42"/>
      <circle cx="50" cy="39" r="33" fill="none" stroke={b} strokeWidth="1.5" strokeDasharray="1 5"/>
      <path d={landscape(style)} fill={c} stroke={a} strokeWidth="1.3" opacity=".8"/>
      {[0,1,2,3,4,5,6].map(i=><path key={i} d="M50 4V10" transform={"rotate("+(i-3)*18+" 50 39)"} stroke={b} strokeWidth="2" strokeLinecap="round"/>)}
      <path d="M4 23h10m-5-5v10M85 11h10m-5-5v10M1 38h5m-2.5-2.5v5" stroke={a} strokeWidth="1.8" strokeLinecap="round"/>
    </>}
    <circle cx="50" cy="39" r="29" fill={c} stroke={b} strokeWidth={small?3:1.6}/>
    <circle cx="50" cy="39" r="25" fill="#060c21" opacity=".32"/>
    {id==="halloween"?<g transform="translate(24 12) scale(.8)">
      <path d="M32 20Q25 9 40 4L43 9Q32 10 36 21" fill="#86d580"/>
      {[19,44,32].map(x=><ellipse key={x} cx={x} cy="36" rx="14" ry="21" fill={x===32?"#ffab40":"#ee6820"} stroke="#b74212"/>)}
      <path d="M13 35L20 24L28 35ZM36 35L44 24L51 35ZM15 40L23 43L27 40L33 45L39 40L42 43L50 40Q32 62 15 40" fill="#361634"/>
    </g>:id==="russia"||id==="flagRu"?<g transform="translate(30 24) rotate(-8 20 15)">
      {["white","#427bff","#ff535d"].map((fill,i)=><path key={fill} transform={"translate(0 "+(i*10)+")"} d="M0 1Q10 -3 20 1T40 1V12Q30 16 20 12T0 12Z" fill={fill}/>)}
    </g>:<Symbol x="28" y="17" width="44" height="44" stroke={a} fill={a} fillOpacity=".23" strokeWidth={small?2.6:1.7}/>}
    {!small&&<>
      <path d="M15 61Q50 78 85 61L78 75Q50 83 22 75Z" fill={c} stroke={b} strokeWidth="1.3"/>
      <g className="festival-satellite"><circle cx="79" cy="58" r="14" fill={c} stroke={a} strokeWidth="1.6"/>
      <Accent x="69" y="48" width="20" height="20" color={b} strokeWidth="2"/></g>
      <path d="M39 71h22" stroke={a} strokeWidth="2.4" strokeLinecap="round"/>
    </>}
  </svg>
});

