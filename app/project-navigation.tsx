"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import type {MouseEvent,ReactNode} from "react";

const marker="monitor-project-return";

export function ProjectLink({href,className,children}:{href:string;className?:string;children:ReactNode}){
  return <Link href={href} className={className} onClick={(event)=>{
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    try {
      const source=new URL(location.href);
      source.searchParams.set("view","projects");
      history.replaceState(history.state,"",source.pathname+source.search+source.hash);
      sessionStorage.setItem("monitor-view","projects");
      sessionStorage.setItem(marker,JSON.stringify({target:href,source:source.pathname+source.search,time:Date.now()}));
    } catch {}
  }}>{children}</Link>;
}

export function ProjectBack({className,children}:{className?:string;children:ReactNode}){
  const router=useRouter();
  function handle(event:MouseEvent<HTMLAnchorElement>){
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    try {
      const saved=JSON.parse(sessionStorage.getItem(marker)||"null");
      const source = typeof saved?.source==="string" ? new URL(saved.source,location.origin) : null;
      if(saved?.target===location.pathname && source?.origin===location.origin && source.pathname==="/" && source.searchParams.get("view")==="projects" && history.length>1 && Date.now()-saved.time<30*60*1000){
        event.preventDefault();
        sessionStorage.removeItem(marker);
        router.back();
      }
    } catch {}
  }
  return <Link href="/?view=projects" className={className} onClick={handle}>{children}</Link>;
}
