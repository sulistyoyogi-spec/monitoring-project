import * as XLSX from 'xlsx';
export type Cell = string | number | null;
export type ProgressData = {approval:Cell[][];spk:Cell[][];ready:Cell[][];delivered:{month:string;year:number;total:number;rows:Cell[][]}[]};
const val=(v:unknown):Cell=>v instanceof Date?new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric',timeZone:'Asia/Jakarta'}).format(v):typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'?v.trim():null;
function data(book:XLSX.WorkBook,name:string){const sheet=book.Sheets[name];return sheet?XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,defval:null,raw:true}):[]}
const months=['JANUARI','FEBRUARI','MARET','APRIL','MEI','JUNI','JULI','AGUSTUS','SEPTEMBER','OKTOBER','NOVEMBER','DESEMBER'];
export function progressFromWorkbook(book:XLSX.WorkBook):ProgressData {
 const table=(name:string,width:number)=>data(book,name).slice(1).filter(r=>typeof r[0]==='number'&&r[1]).map(r=>Array.from({length:width},(_,i)=>val(r[i])));
 const approvalSource=data(book,'APPROVAL'), noteColumn=(approvalSource[0]||[]).findIndex(cell=>String(cell??'').trim().toUpperCase()==='KETERANGAN');
 const approval=approvalSource.slice(1).filter(r=>typeof r[0]==='number'&&r[1]).map(r=>[...Array.from({length:7},(_,i)=>val(r[i])),noteColumn<0?null:val(r[noteColumn])]),spk=table('SPK',6),ready=table('PANEL SIAP KIRIM',9);
 const dateCell=(v:Cell)=>typeof v==='number'?new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000)):v;
 approval.forEach(r=>{r[5]=dateCell(r[5]);r[6]=dateCell(r[6])});spk.forEach(r=>{r[3]=dateCell(r[3])});ready.forEach(r=>{r[8]=dateCell(r[8])});
 const source=data(book,'PROJECT DELIVERED'),delivered:ProgressData['delivered']=[];let year=0,current:ProgressData['delivered'][number]|undefined,hasWeek=false;
 for(const row of source){const first=String(row[0]??'').trim(),name=String(row[1]??'').trim().toUpperCase(),found=first.match(/DELIVERED\s*(20\d{2})/i);if(found){year=Number(found[1]);continue}if(first.toUpperCase()==='WEEK'&&/PROJECT/.test(name)){hasWeek=true;continue}if(!first&&months.includes(name)){current={month:name,year:year||new Date().getFullYear(),total:0,rows:[]};delivered.push(current)}else if(current&&!first&&name===`TOTAL ${current.month}`)current.total=Number(row[4])||0;else if(current&&row[1]&&!/^TOTAL\b/.test(name)&&(typeof row[0]==='number'||(hasWeek&&(!first||/^(?:WEEK\s*)?\d+$/i.test(first))))){const week=hasWeek?(first.match(/\d+/)?.[0]??null):null;current.rows.push([...row.slice(1,5).map(val),week?Number(week):null]);}}
 return {approval,spk,ready,delivered};
}
