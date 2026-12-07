import {google}from"googleapis";
import * as XLSX from"xlsx";
import {forecastFromWorkbook,annualForecastFromWorkbook} from "./forecast";
import {revalidateTag} from "next/cache";

const wanted:Record<string,string>={year:"TAHUN PROYEK",code:"KODE PROYEK",project:"NAMA PROYEK",customer:"NAMA PEMESAN",panel:"NAMA PANEL",pc:"NAMA PC",pe:"NAMA PE",pa:"NAMA PA",sales:"NAMA SALES",termPayment:"TERM PAYMENT",pic:"PIC",phone:"KONTAK PIC",value:"HARGA PANEL",approvalTarget:"TARGET APPROVAL",approvalActual:"TERIMA APPROVAL",spkFinished:"SPK SELESAI",spkTarget:"TARGET SPK",fgTarget:"TARGET FG (SPK)",fgActual:"FG (REAL FG)",deliveryTarget:"TARGET KIRIM (SESUAI SPK)",deliveryActual:"REAL KIRIM"};
const aliases:Record<string,string[]>={termPayment:["TERM PAY","TERM OF PAYMENT","TERM PEMBAYARAN","PAYMENT TERM"],pic:["NAMA PIC","PIC PROYEK"],phone:["KONTAK","NO HP PIC","NO. HP PIC","NO TELP PIC","NO. TELP PIC","NO TELEPON PIC","NOMOR HP PIC","PHONE PIC","TELEPON PIC"],spkFinished:["TANGGAL SPK SELESAI","TGL SPK SELESAI"]};
const normalized=(v:unknown)=>String(v??"").toUpperCase().replace(/[^A-Z0-9]/g,"");
const date=(v:unknown)=>v instanceof Date?v.toISOString().slice(0,10):null;
const value=(v:unknown)=>typeof v==="string"?v.trim()||null:v??null;
const money=(v:unknown)=>{if(typeof v==="number")return Number.isFinite(v)?v:0;const parsed=Number(String(v??"").replace(/[^0-9,-]/g,"").replace(/,/g,"."));return Number.isFinite(parsed)?parsed:0;};
function state(row:Record<string,unknown>){if(row.deliveryActual)return"Terkirim";if(row.fgActual)return"FG";if(row.spkFinished)return"Produksi";if(row.approvalActual)return"SPK";if(row.approvalTarget)return"Approval";return"Drawing";}
function risk(row:Record<string,unknown>){if(row.deliveryActual)return"Normal";const due=[row.deliveryTarget,row.fgTarget,row.approvalTarget].find(v=>typeof v==="string")as string|undefined;if(!due)return"Normal";const days=(new Date(`${due}T00:00:00`).getTime()-Date.now())/86400000;return days<0?"Terlambat":days<=14?"Perlu perhatian":"Normal";}
type WorkbookStyles={CellXf?:Array<{fontId?:number}>;Fonts?:Array<{bold?:boolean|number}>};
const blank=(value:unknown)=>value===null||value===undefined||String(value).trim()==="";
const floorMarker=(sheetXml:string,styles:WorkbookStyles,rowNumber:number,cells:unknown[])=>{const cell=sheetXml.match(new RegExp(`<c\\b(?=[^>]*\\br="O${rowNumber}")[^>]*\\bs="(\\d+)"[^>]*>`)),styleId=cell?Number(cell[1]):-1,fontId=styleId>=0?styles.CellXf?.[styleId]?.fontId:undefined;return Boolean(styles.Fonts?.[fontId??-1]?.bold)&&cells.slice(15).every(blank);};
async function supabase(path:string,init:RequestInit={}){const key=process.env.SUPABASE_SECRET_KEY!;const response=await fetch(`${process.env.SUPABASE_URL}/rest/v1/${path}`,{...init,headers:{apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json",...(init.headers||{})}});if(!response.ok)throw new Error(`Supabase: ${await response.text()}`);return response;}
async function currentSourceIds(){const ids:string[]=[];for(let from=0;;from+=1000){const response=await supabase("project_rows?select=id&id=like.*%3A%3A*",{headers:{Range:`${from}-${from+999}`}}),page=await response.json()as Array<{id:string}>;ids.push(...page.map(row=>row.id));if(page.length<1000)return ids;}}
async function deleteRows(ids:string[]){for(let i=0;i<ids.length;i+=50){const values=ids.slice(i,i+50).map(id=>`\"${id.replace(/\\/g,"\\\\").replace(/\"/g,"\\\"")}\"`).join(","),filter=`in.(${values})`;await supabase(`project_rows?${new URLSearchParams({id:filter}).toString()}`,{method:"DELETE"});}}

export async function GET(request:Request){
  if(request.headers.get("authorization")!==`Bearer ${process.env.CRON_SECRET}`)return new Response("Unauthorized",{status:401});
  try{
    const auth=new google.auth.JWT({email:process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,key:process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g,"\n"),scopes:["https://www.googleapis.com/auth/drive.readonly"]});
    const drive=google.drive({version:"v3",auth});
    let fileId=process.env.GOOGLE_DRIVE_FILE_ID!;
    let metadata=await drive.files.get({fileId});
    if(metadata.data.mimeType==="application/vnd.google-apps.shortcut"&&metadata.data.shortcutDetails?.targetId){fileId=metadata.data.shortcutDetails.targetId;metadata=await drive.files.get({fileId});}
    const file=metadata.data.mimeType==="application/vnd.google-apps.spreadsheet"?await drive.files.export({fileId,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},{responseType:"stream"}):await drive.files.get({fileId,alt:"media"},{responseType:"stream"});
    const chunks:Buffer[]=[];for await(const chunk of file.data as AsyncIterable<Buffer|string>)chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));
    const bytes=Buffer.concat(chunks),book=XLSX.read(bytes,{type:"buffer",cellDates:true}),databaseIndex=Math.max(0,book.SheetNames.indexOf("DATABASE")),sheet=book.Sheets["DATABASE"]||book.Sheets[book.SheetNames[0]],forecasts=forecastFromWorkbook(book),annualForecasts=annualForecastFromWorkbook(book),directory=(book as typeof book&{Directory?:{sheets?:string[]}}).Directory,sheetPath=directory?.sheets?.[databaseIndex],archive=XLSX.CFB.read(bytes,{type:"buffer"}),sheetEntry=sheetPath?XLSX.CFB.find(archive,`Root Entry${sheetPath}`):null,sheetXml=sheetEntry?.content?Buffer.from(sheetEntry.content).toString("utf8"):"",styles=((book as typeof book&{Styles?:WorkbookStyles}).Styles||{});
    const rows=XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,defval:null,raw:true});
    const headers=rows[1].map(value);const at:Record<string,number>=Object.fromEntries(headers.map((h,i)=>[normalized(h),i]));
    const column=(key:string,label:string)=>{for(const candidate of[label,...(aliases[key]||[])]){const index=at[normalized(candidate)];if(index!==undefined)return index;}return-1;};
    const directColumn=(label:string)=>at[normalized(label)]??-1;
    const productionValue=(cells:unknown[],label:string)=>{const index=directColumn(label);return index<0?null:value(cells[index]);};
    const projects=rows.slice(2).map((cells,index)=>{const row:Record<string,unknown>={};for(const[key,label]of Object.entries(wanted)){const index=column(key,label),raw=index<0?null:cells[index];row[key]=key.endsWith("Target")||key.endsWith("Actual")||key==="spkFinished"?date(raw):value(raw);}row.pe=value(cells[25]);row.pa=value(cells[26]);row.approvalActual=date(cells[39]);row.spkFinished=date(cells[41]);row.fgTarget=date(cells[42]);row.fgActual=date(cells[45]);row.approvalTarget=date(cells[49]);row.spkTarget=date(cells[50]);row.panelCode=value(cells[16]);row.bomCode=value(cells[17]);row.panelType=value(cells[18]);row.qty=value(cells[19]);row.mainComponent=value(cells[29]);row.targetFg=date(cells[42]);row.m=productionValue(cells,"M");row.em=productionValue(cells,"EM");row.el=productionValue(cells,"EL");row.qc=productionValue(cells,"QC");row.componentStatus=value(cells[83]);row.cancellationNote=value(cells[61]);row.floorMarker=floorMarker(sheetXml,styles,index+3,cells);row.sourceRow=index+3;if(!row.code&&!row.project)return null;row.status=state(row);row.risk=risk(row);return{id:`${row.code||"tanpa-kode"}::${row.panel||"tanpa-panel"}::${index}`,year:Number(row.year)||null,code:row.code,project:row.project,customer:row.customer,pc:row.pc||row.pe||row.sales,status:row.status,risk:row.risk,delivery_target:row.deliveryTarget,payload:row};}).filter(Boolean);
    const previousIds=await currentSourceIds();
    for(let i=0;i<projects.length;i+=500)await supabase("project_rows?on_conflict=id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(projects.slice(i,i+500))});
    const currentIds=new Set(projects.map((project:any)=>project.id));const staleIds=previousIds.filter(id=>!currentIds.has(id));await deleteRows(staleIds);
    await supabase("project_rows?id=like.panel_*",{method:"DELETE"});await supabase("project_rows?id=like.row_*",{method:"DELETE"});
    const counted=projects.filter((p:any)=>!p.payload.floorMarker),active=counted.filter((p:any)=>p.status!=="Terkirim");const summary={generatedAt:new Date().toISOString(),totalRows:counted.length,removedRows:staleIds.length,activeRows:active.length,lateRows:active.filter((p:any)=>p.risk==="Terlambat").length,attentionRows:active.filter((p:any)=>p.risk==="Perlu perhatian").length,activeValue:active.reduce((n:number,p:any)=>n+Number(p.payload.value||0),0),forecasts,annualForecasts};
    await supabase("monitor_summary?on_conflict=id",{method:"POST",headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({id:"current",payload:summary})});
    revalidateTag("monitor-dashboard");
    return Response.json(summary);
  }catch(error){console.error(error);const details=error instanceof Error?error.message:"Kesalahan tidak dikenal";return Response.json({error:"Sinkronisasi gagal",details},{status:500});}
}
