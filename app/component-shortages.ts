type ComponentRow={payload?:Record<string,unknown>};
export type ComponentShortage={bom:string;details:string[]};

const clean=(value:unknown)=>String(value??"").trim().replace(/\s+/g," ");
const key=(value:string)=>value.toLocaleUpperCase("id-ID");

// Only treat a status as complete when it contains no qualification such as
// "lengkap kecuali ...". Composite codes can have separate "lengkap" notes.
function isComplete(status:string){
  if (/^(?:komponen\s+)?(?:sudah\s+)?lengkap[.!]?$/i.test(status) || /^tidak\s+ada\s+kekurangan(?:\s+komponen)?[.!]?$/i.test(status)) return true;
  return status.toLowerCase()
    .replace(/\b\d{2}\.\d{3,}[a-z0-9]*\b/g," ")
    .replace(/\blengkap\b/g," ")
    .replace(/\b[a-z]\b/g," ")
    .replace(/[\s,;:()&./-]+/g,"")==="";
}

function splitLetterStatuses(bom:string,status:string):Array<{bom:string;status:string}>|null{
  const head=bom.match(/^(\d{2}\.\d{3,})([A-Z])(?=$|[\s,;&])/i);
  if(!head)return null;
  const tail=bom.slice(head[0].length);
  if(!/^[\s,;&A-Z]*$/i.test(tail))return null;
  const letters=new Set((head[2]+tail.replace(/[^A-Z]/gi,"")).toUpperCase().split(""));
  if(letters.size<2)return null;
  const out:Array<{bom:string;status:string}>=[];let pos=0;
  while(pos<status.length){
    const start=status.slice(pos).match(/^[\s,;&]*([A-Z])\s*\(/i);
    if(!start||!letters.has(start[1].toUpperCase()))return null;
    let depth=1,i=pos+start[0].length,contentStart=i;
    for(;i<status.length&&depth;i++){if(status[i]==="(")depth++;else if(status[i]===")")depth--}
    if(depth)return null;
    out.push({bom:head[1]+start[1].toUpperCase(),status:clean(status.slice(contentStart,i-1))});pos=i;
    if(/^[\s,;&]*$/.test(status.slice(pos)))break;
  }
  return out.length>1?out:null;
}

export function componentShortages(rows:ComponentRow[]):ComponentShortage[]{
  const grouped=new Map<string,ComponentShortage>();
  const add=(bom:string,status:string)=>{
    if(!status||isComplete(status))return;
    const normalizedBom=key(bom);
    const entry=grouped.get(normalizedBom)||{bom:bom||"BOM tidak tersedia",details:[]};
    let detail=status;
    if(bom && key(status).startsWith(normalizedBom)){
      const tail=status.slice(bom.length);
      if(/^\s*[:\-]/.test(tail)) detail=tail.replace(/^\s*[:\-]\s*/,"");
    }
    if(detail&&!entry.details.some(existing=>key(existing)===key(detail)))entry.details.push(detail);
    grouped.set(normalizedBom,entry);
  };
  for(const row of rows){
    const bom=clean(row.payload?.bomCode), status=clean(row.payload?.componentStatus);
    const letterParts=splitLetterStatuses(bom,status);
    const codes=[...bom.matchAll(/\b\d{2}\.\d{3,}[A-Z0-9]+\b/gi)].map(match=>key(match[0]));
    const parts=[...status.matchAll(/(?:^|[,;]\s*)(\d{2}\.\d{3,}[A-Z0-9]+)\s*:\s*/gi)];
    if(letterParts){
      for(const part of letterParts)add(part.bom,part.status);
    }else if(codes.length>1 && parts.length>1 && parts.some(part=>codes.includes(key(part[1])))){
      for(let i=0;i<parts.length;i++){
        const part=parts[i], code=clean(part[1]);
        if(!codes.includes(key(code)))continue;
        const start=part.index!+part[0].length, end=i+1<parts.length?parts[i+1].index!:status.length;
        add(code,clean(status.slice(start,end)));
      }
    }else add(bom,status);
  }
  return [...grouped.values()];
}
