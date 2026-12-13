import * as XLSX from 'xlsx';
export type Cell = string | number | null;
export type ProgressData = {approval:Cell[][];spk:Cell[][];ready:Cell[][];delivered:{month:string;year:number;total:number;rows:Cell[][]}[]};
const val=(v:unknown):Cell=>v instanceof Date?new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(v):typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'?v.trim():null;
function data(book:XLSX.WorkBook,name:string){const sheet=book.Sheets[name];return sheet?XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,defval:null,raw:true}):[]}
const months=['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI','AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
export function progressFromWorkbook(book:XLSX.WorkBook):ProgressData {
 const table=(name:string,width:number)=>data(book,name).slice(1).filter(r=>typeof r[0]==='number'&&r[1]).map(r=>Array.from({length:width},(_,i)=>val(r[i])));
 const approval=table('APPROVAL',7),spk=table('SPK',6),ready=table('PANEL SIAP KIRIM',9);
 const dateCell=(v:Cell)=>typeof v==='number'?new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000)):v;
 approval.forEach(r=>{r[5]=dateCell(r[5]);r[6]=dateCell(r[6])});spk.forEach(r=>{r[3]=dateCell(r[3])});ready.forEach(r=>{r[8]=dateCell(r[8])});
 const source=data(book,'PROJECT DELIVERED'),delivered:ProgressData['delivered']=[];let year=0,current:ProgressData['delivered'][number]|undefined;
 for(const row of source){const first=String(row[0]??''),name=String(row[1]??'').trim().toUpperCase(),found=first.match(/DELIVERED\s*(20\d{2})/i);if(found){year=Number(found[1]);continue}if(!row[0]&&months.includes(name)){current={month:name,year:year||new Date().getFullYear(),total:0,rows:[]};delivered.push(current)}else if(current&&!row[0]&&name===`TOTAL ${current.month}`)current.total=Number(row[4])||0;else if(current&&typeof row[0]==='number'&&row[1])current.rows.push(row.slice(1,5).map(val));}
 return {approval,spk,ready,delivered};
}
