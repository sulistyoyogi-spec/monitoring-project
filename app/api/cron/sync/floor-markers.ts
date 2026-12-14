import * as XLSX from "xlsx";
import {posix} from "node:path";
import {createHash} from "node:crypto";
import verifiedFloorMarkers from "./verified-floor-markers.json";

type Styles={CellXf?:Array<{fontId?:number}>;Fonts?:Array<{bold?:boolean|number;color?:{rgb?:string;theme?:number;indexed?:number;tint?:number;auto?:boolean}}>};
const attribute=(tag:string,name:string)=>tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`))?.[1];
const isBlack=(color:NonNullable<Styles["Fonts"]>[number]["color"])=>{
  if(!color||color.auto)return true;
  if(color.tint)return false;
  if(color.rgb)return /^(?:FF)?000000$/i.test(color.rgb);
  if(color.indexed!==undefined)return color.indexed===8||color.indexed===64;
  return color.theme===1;
};

/** Resolve the sheet through workbook relationships, not ZIP file order. */
export function databaseFloorStyles(book:XLSX.WorkBook,archive:ReturnType<typeof XLSX.CFB.read>,sheetName:string){
  const sheet=book.Workbook?.Sheets?.find(item=>item.name===sheetName);
  const id=(sheet as (typeof sheet & {id?:string}))?.id;
  const rels=XLSX.CFB.find(archive,"Root Entry/xl/_rels/workbook.xml.rels");
  if(!id || !rels?.content)throw new Error("Format sheet DATABASE tidak dapat dibaca: relasi workbook tidak tersedia.");
  const xml=Buffer.from(rels.content).toString("utf8");
  const relationship=[...xml.matchAll(/<Relationship\b[^>]*\/?\s*>/g)].map(m=>m[0]).find(tag=>attribute(tag,"Id")===id);
  const target=relationship&&attribute(relationship,"Target");
  const type=relationship&&attribute(relationship,"Type");
  if(!target || !type?.endsWith("/worksheet"))throw new Error("Format sheet DATABASE tidak dapat dibaca: relasi worksheet tidak ditemukan.");
  const path=target.startsWith("/")?posix.normalize(target):posix.resolve("/xl",target);
  if(!path.startsWith("/xl/worksheets/"))throw new Error("Format sheet DATABASE tidak dapat dibaca: lokasi worksheet tidak valid.");
  const entry=XLSX.CFB.find(archive,`Root Entry${path}`);
  if(!entry?.content)throw new Error("Format sheet DATABASE tidak dapat dibaca: file worksheet tidak ditemukan.");
  const content=Buffer.from(entry.content).toString("utf8");
  const styles=(book as XLSX.WorkBook & {Styles?:Styles}).Styles;
  if(!styles?.CellXf||!styles.Fonts)throw new Error("Format sheet DATABASE tidak dapat dibaca: gaya huruf tidak tersedia.");
  const boldRows=new Set<number>();
  for(const match of content.matchAll(/<c\b(?=[^>]*\br=["']O\d+["'])[^>]*>/g)){
    const tag=match[0],address=attribute(tag,"r"),style=attribute(tag,"s");
    if(!address||style===undefined||!/^\d+$/.test(style))continue;
    const fontId=styles.CellXf[Number(style)]?.fontId;
    const font=fontId===undefined?undefined:styles.Fonts[fontId];
    if(font?.bold&&isBlack(font.color))boldRows.add(Number(address.slice(1)));
  }
  return boldRows;
}

export function isSourceFloorMarker(boldRows:Set<number>,rowNumber:number,cells:unknown[]){
  return boldRows.has(rowNumber)&&cells.slice(15).every(value=>value===null||value===undefined||String(value).trim()==="");
}

// Preserve only identities verified in an earlier bold-and-empty source; do not infer from names.
const verifiedMarkers=new Set(verifiedFloorMarkers);
export function isPreviouslyVerifiedFloorMarker(cells:unknown[]){
  const normalize=(v:unknown)=>String(v??"").trim().replace(/\s+/g," ").toUpperCase();
  const identity=[cells[2],cells[13],cells[14]].map(normalize);
  if(identity.some(part=>!part)||cells.slice(15,21).some(v=>v!==null&&v!==undefined&&String(v).trim()!==""))return false;
  return verifiedMarkers.has(createHash("sha256").update(JSON.stringify(identity)).digest("hex"));
}
