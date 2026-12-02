import {useId,useState} from 'react';
type Item={id:string;name:string;grade_id?:string};
export type TeachingChoice={entry:string;grade:string;section:string};
export function TeachingAreaBoard({entries,grades,sections,value,onChange,disabled}:{entries:Item[];grades:Item[];sections:Item[];value:TeachingChoice[];onChange:(value:TeachingChoice[])=>void;disabled:boolean}){
 const id=useId();
 const [enabled,setEnabled]=useState<string[]>(()=>[...new Set(value.map(row=>row.entry))]);
 grades=[...grades].sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));
 sections=[...sections].sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));
 const available=sections.filter(section=>grades.some(grade=>grade.id===section.grade_id));
 function toggle(entry:string,targets:Item[],checked:boolean){
  const remaining=value.filter(row=>row.entry!==entry||!targets.some(target=>target.id===row.section));
  onChange(checked?[...remaining,...targets.map(target=>({entry,grade:target.grade_id!,section:target.id}))]:remaining);
 }
 return <fieldset className="vp-teaching-areas" disabled={disabled}><legend>Áreas y aulas que enseña</legend>
 {entries.map(item=>{
  const selected=value.filter(row=>row.entry===item.id);const expanded=enabled.includes(item.id)||selected.length>0;
  const panelId=`${id}-${item.id}`;
  return <div className="vp-area-inline" key={item.id}>
   <div className="vp-area-option"><input type="checkbox" aria-label={item.name} aria-expanded={expanded} aria-controls={panelId} checked={expanded} onChange={event=>{
    if(event.target.checked)setEnabled(old=>[...old,item.id]);
    else{setEnabled(old=>old.filter(entry=>entry!==item.id));onChange(value.filter(row=>row.entry!==item.id));}
   }}/><strong>{item.name}</strong>{selected.length>0&&<span>{selected.length} {selected.length===1?'aula':'aulas'}</span>}</div>
   {expanded&&<section id={panelId} className="vp-area-inline-panel" aria-label={`Aulas de ${item.name}`}>
    <label className="vp-area-all"><input type="checkbox" checked={available.length>0&&available.every(section=>selected.some(row=>row.section===section.id))} disabled={!available.length} onChange={event=>toggle(item.id,available,event.target.checked)}/>Todas las aulas del colegio</label>
    {grades.map(grade=>{const targets=available.filter(section=>section.grade_id===grade.id);return <div className="vp-area-grade" key={grade.id}>
     <strong>{grade.name}</strong><label><input type="checkbox" checked={targets.length>0&&targets.every(target=>selected.some(row=>row.section===target.id))} disabled={!targets.length} onChange={event=>toggle(item.id,targets,event.target.checked)}/>Todo el grado</label>
     <div>{targets.map(section=><label key={section.id}><input type="checkbox" aria-label={`${grade.name} · Sección ${section.name}`} checked={selected.some(row=>row.section===section.id)} onChange={event=>toggle(item.id,[section],event.target.checked)}/>{section.name}</label>)}</div>
    </div>;})}
    {!available.length&&<p role="status">No hay secciones disponibles. Revisa el catálogo académico.</p>}
   </section>}
  </div>;
 })}</fieldset>;
}
