"use client";
type ServerAction=(formData:FormData)=>void|Promise<void>;
export function ConfirmForm({action,fields,label,confirmation,className="text-[11px] font-bold text-td-primary hover:underline"}:{action:ServerAction;fields:Record<string,string>;label:string;confirmation:string;className?:string}){return <form action={action} onSubmit={event=>{if(!window.confirm(confirmation))event.preventDefault();}} className="inline-flex">{Object.entries(fields).map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}<button className={className}>{label}</button></form>}
