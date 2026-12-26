function mapLines(value:string, transform:(lines:string[])=>string[]){
  const delimiter=value.includes("\r\n")?"\r\n":"\n";
  const lines=value.split(/\r?\n/);
  const trailing=value.endsWith("\n");
  if(trailing) lines.pop();
  return transform(lines).join(delimiter)+(trailing?delimiter:"");
}
export function uniqueLines(value:string){
  return mapLines(value,lines=>Array.from(new Set(lines)));
}
export function orderedLines(value:string,locale:string){
  const collator=new Intl.Collator(locale,{numeric:true,sensitivity:"base"});
  return mapLines(value,lines=>lines.sort(collator.compare));
}
export function cleanLines(value:string){
  return mapLines(value,lines=>lines.filter(line=>line.trim()!==""));
}
