import {useEffect,useState} from 'react';
import {AccountError,type Account,type AccountClient} from './accounts.js';
import {useActionFeedback} from './ActionFeedback.js';

export function TeacherAccountPicker({client,onExpired,onSelect,disabled}:{client:AccountClient;onExpired:()=>void;onSelect:(account:Account|null)=>void;disabled:boolean}){
 const feedback=useActionFeedback();
 const [query,setQuery]=useState(''),[status,setStatus]=useState<''|'active'|'inactive'>('');
 const [items,setItems]=useState<Account[]>([]),[selected,setSelected]=useState<Account|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[blocked,setBlocked]=useState(false);
 const [cursor,setCursor]=useState<string|null>(null),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;setBusy(true);const timer=setTimeout(()=>{
  void client.directory('',null,{role:'teacher',search:query,status}).then(page=>{if(active){setItems(page.items);setCursor(page.next_after);}}).catch(error=>{if(active){setItems([]);setNotice('No se pudieron consultar los docentes.');if(error instanceof AccountError&&[401,419].includes(error.status??0))onExpired();}}).finally(()=>{if(active)setBusy(false);});
 },250);return()=>{active=false;clearTimeout(timer);};},[client,query,status,refresh]);
 async function changeStatus(){if(!selected||busy||blocked)return;const target=selected;
  if(!await feedback.confirm({title:target.active?'¿Desactivar docente?':'¿Activar docente?',message:target.name+' · Se actualizará el acceso de su cuenta.',danger:target.active}))return;
  setBusy(true);setNotice('');try{await client.action(target.id,target.active?'deactivate':'reactivate');const updated={...target,active:!target.active};setSelected(updated);onSelect(updated);setRefresh(x=>x+1);setNotice(updated.active?'Docente activo.':'Docente inactivo.');feedback.success(updated.active?'Docente activado.':'Docente desactivado.');}
  catch(error){setNotice('No se pudo confirmar el cambio. Revisa Usuarios antes de repetirlo.');if(error instanceof AccountError){if(error.uncertain)setBlocked(true);if([401,419].includes(error.status??0))onExpired();}}
  finally{setBusy(false);}
 }
 return <div className="vp-teacher-account-picker">
  <label>Docente<input type="search" placeholder="Buscar docente por nombre o usuario…" value={selected?.name??query} disabled={disabled||busy&&!!selected} onChange={event=>{setQuery(event.target.value);setSelected(null);onSelect(null);}}/></label>
  <label>Estado<select value={status} disabled={disabled||busy} onChange={event=>{setStatus(event.target.value as typeof status);setSelected(null);onSelect(null);}}><option value="">Todos</option><option value="active">Activo</option><option value="inactive">Inactivo</option></select></label>
  {!selected&&<div className="vp-teacher-results" aria-label="Docentes encontrados">{busy?<p role="status">Buscando…</p>:items.map(account=><label className="vp-teacher-result" key={account.id}><input type="radio" name="teacher_selection" value={account.id} checked={false} disabled={disabled} onChange={()=>{setSelected(account);onSelect(account);}}/>{account.name} <span className={'vp-users-status '+(account.active?'is-active':'is-inactive')}>{account.active?'Activo':'Inactivo'}</span></label>)}{!busy&&!items.length&&<p>No se encontraron docentes.</p>}{cursor&&!busy&&<button type="button" onClick={async()=>{setBusy(true);try{const page=await client.directory('',cursor,{role:'teacher',search:query,status});setItems(old=>[...old,...page.items]);setCursor(page.next_after);}catch{setNotice('No se pudieron cargar más docentes.');}finally{setBusy(false);}}}>Ver más docentes</button>}</div>}
  {selected&&<div className="vp-teacher-selected"><strong>{selected.name}</strong><span className={'vp-users-status '+(selected.active?'is-active':'is-inactive')}>{selected.active?'Activo':'Inactivo'}</span><button type="button" disabled={disabled||busy||blocked} onClick={()=>void changeStatus()}>{selected.active?'Desactivar':'Activar docente'}</button><button type="button" disabled={busy} onClick={()=>{setSelected(null);onSelect(null);}}>Cambiar docente</button></div>}
  {notice&&<p role="status">{notice}</p>}
 </div>;
}
