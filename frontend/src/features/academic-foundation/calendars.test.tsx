import {renderToStaticMarkup} from 'react-dom/server';
import {calendarBlocks,calendarDraft,calendarRevision,createCalendarClient,nationalCalendar2026} from './calendars.js';
import {CalendarWorkspace} from './CalendarWorkspace.js';
import {createAcademicClient,AcademicApiError} from './api.js';
import {prepareCalendar,generateCalendarWeeks,calendarGaps,orderedCalendarBlocks} from './calendar-form.js';
type Case=readonly [string,()=>void|Promise<void>];
function assert(value:unknown):asserts value{if(!value)throw new Error('Calendar assertion failed');}
function rejects(fn:()=>unknown){try{fn();return false;}catch{return true;}}
const blocks=[{kind:'teaching' as const,start_on:'2026-03-16',end_on:'2026-03-20',weeks:[{number:1,start_on:'2026-03-16',end_on:'2026-03-20'}]}];
const draft={id:'1',period_id:'2',base_revision_id:null,version:1,state:'draft',blocks};
function response(data:unknown){return new Response(JSON.stringify({data}));}
export const calendarCases:readonly Case[]=[
 ['automatic calendar generation preserves 36 annual weeks and does not mutate source dates',()=>{
  const source=nationalCalendar2026(),before=JSON.stringify(source);
  const result=generateCalendarWeeks(source,{start_on:'2026-01-01',end_on:'2026-12-31'});
  assert(result.flatMap(block=>block.weeks).length===36);
  assert(result.flatMap(block=>block.weeks).every((week,index)=>week.number===index+1));
  assert(result.filter(block=>block.kind==='management').every(block=>block.weeks.length===0));
  assert(JSON.stringify(source)===before);
 }],
 ['automatic weeks respect partial school weeks, weekends and month boundaries',()=>{
  const source=Array.from({length:4},(_,i)=>({kind:'teaching' as const,start_on:`2026-0${i+6}-12`,end_on:`2026-0${i+6}-23`,weeks:[]}));
  const result=generateCalendarWeeks(source,{start_on:'2026-06-12',end_on:'2026-12-12'});
  const first=result[0]!.weeks;
  assert(first.length===3&&first[0]?.start_on==='2026-06-12'&&first[0]?.end_on==='2026-06-12');
  assert(first[1]?.start_on==='2026-06-15'&&first[1]?.end_on==='2026-06-19');
  assert(first[2]?.start_on==='2026-06-22'&&first[2]?.end_on==='2026-06-23');
  assert(result.flatMap(block=>block.weeks).every(week=>![0,6].includes(new Date(week.start_on+'T12:00:00Z').getUTCDay())));
 }],
 ['calendar generation rejects overlaps and incomplete intervals rather than guessing dates',()=>{
  const source=nationalCalendar2026(),period={start_on:'2026-01-01',end_on:'2026-12-31'};
  assert(rejects(()=>generateCalendarWeeks(source.map((block,i)=>i===1?{...block,start_on:'2026-03-01'}:block),period)));
  assert(rejects(()=>generateCalendarWeeks(source.map((block,i)=>i===1?{...block,start_on:''}:block),period)));
 }],
 ['calendar gap warnings ignore ordinary weekends and retain unprogrammed weekdays',()=>{
  const source=[{kind:'teaching' as const,start_on:'2026-06-12',end_on:'2026-06-12',weeks:[]},{kind:'teaching' as const,start_on:'2026-06-15',end_on:'2026-06-19',weeks:[]}];
  assert(calendarGaps(source,{start_on:'2026-06-12',end_on:'2026-06-21'}).length===0);
  assert(calendarGaps(source,{start_on:'2026-06-12',end_on:'2026-06-23'})[0]?.end_on==='2026-06-23');
 }],
 ['a new calendar version strips published week identities without modifying the prior revision',()=>{
  const source=[{kind:'teaching' as const,start_on:'2026-06-15',end_on:'2026-06-19',weeks:[{number:1,id:'a'.repeat(32),start_on:'2026-06-15',end_on:'2026-06-19'}]}];
  const copy=orderedCalendarBlocks(source);assert(!('id' in copy[0]!.weeks[0]!));assert(source[0]?.weeks[0]?.id==='a'.repeat(32));
 }],
 ['calendar editor identifies missing dates, weeks and period boundaries before saving',()=>{
  const period={start_on:'2026-06-12',end_on:'2026-12-12'};
  const valid=Array.from({length:4},(_,i)=>({kind:'teaching' as const,start_on:`2026-0${i+6}-15`,end_on:`2026-0${i+6}-19`,weeks:[{number:0,start_on:`2026-0${i+6}-15`,end_on:`2026-0${i+6}-19`}]}));
  const message=(input:typeof valid)=>{try{prepareCalendar(input,period);return '';}catch(error){return (error as Error).message;}};
  assert(message(valid.slice(0,3)).includes('cuatro bimestres'));
  assert(message(valid.map((b,i)=>i===0?{...b,start_on:''}:b)).includes('Intervalo 1: completa'));
  assert(message(valid.map((b,i)=>i===0?{...b,weeks:[]}:b)).includes('añade las semanas'));
  assert(message(valid.map((b,i)=>i===0?{...b,start_on:'2026-03-01'}:b)).includes('2026-06-12'));
  assert(message(valid.map((b,i)=>i===1?{...b,start_on:'2026-06-18'}:b)).includes('superpone'));
  assert(prepareCalendar(valid,period)[3]?.weeks[0]?.number===4);
 }],
 ['calendar national template has 36 dated teaching weeks and management gaps',()=>{const value=calendarBlocks(nationalCalendar2026());assert(value.length===9&&value.reduce((n,b)=>n+b.weeks.length,0)===36);assert(value[1]?.weeks[0]?.start_on==='2026-03-16'&&value[7]?.weeks[8]?.end_on==='2026-12-18');}],
 ['calendar contracts reject fabricated scope, overlap and unexpected week identity',()=>{assert(rejects(()=>calendarDraft({...draft,actor_id:'1'})));assert(rejects(()=>calendarBlocks([{...blocks[0],weeks:[{...blocks[0]!.weeks[0],end_on:'2026-03-21'}]}])));assert(rejects(()=>calendarBlocks([{...blocks[0],weeks:[{...blocks[0]!.weeks[0],id:'a'.repeat(32)}]}])));}],
 ['published calendar requires retained unique week identities',()=>{const revision={id:'3',period_id:'2',source:'PAT fixture',recorded_at:'2026-10-08 12:00:00.000000',blocks:[{...blocks[0],weeks:[{...blocks[0]!.weeks[0],id:'a'.repeat(32)}]}]};assert(calendarRevision(revision).blocks[0]?.weeks[0]?.id==='a'.repeat(32));assert(rejects(()=>calendarRevision({...revision,blocks})));}],
 ['calendar write uses relative CSRF cookie transport and no authority fields',async()=>{let url='',init:RequestInit={};const client=createCalendarClient(()=> 'fixture-token',async(input,options)=>{url=String(input);init=options??{};return response(draft);});await client.create('2',blocks);assert(url==='/academic/periods/2/calendar-drafts'&&init.credentials==='same-origin'&&init.redirect==='error');assert((init.headers as Record<string,string>)['X-CSRF-TOKEN']==='fixture-token');assert(init.body===JSON.stringify({blocks}));}],
 ['unknown calendar create cannot replay or resume after unrelated consultation',async()=>{let calls=0;const client=createCalendarClient(()=> 'fixture-token',async input=>{calls++;if(calls===1)throw new Error('Lost response');return String(input).endsWith('/calendar')?response(null):response({items:[],next_after:null});});try{await client.create('2',blocks);}catch(error){assert(error instanceof AcademicApiError&&error.outcomeUnknown);}assert(client.isUncertain());try{await client.create('2',blocks);}catch{}assert(calls===1&&rejects(()=>client.resumeWrites()));await client.consult('3');assert(rejects(()=>client.resumeWrites()));await client.consult('2');assert(client.isUncertain());client.resumeWrites();assert(!client.isUncertain());}],
 ['calendar consultation checks every paginated draft before review',async()=>{let calls=0;const first=Array.from({length:50},(_,index)=>({...draft,id:String(index+1)}));const client=createCalendarClient(()=> 'token',async()=>{calls++;return calls===1?response(null):calls===2?response({items:first,next_after:'50'}):response({items:[{...draft,id:'51'}],next_after:null});});const result=await client.consult('2');assert(result.drafts.length===51&&calls===3);}],
 ['calendar malformed mutation response blocks new changes',async()=>{const client=createCalendarClient(()=> 'token',async()=>response({...draft,version:'1'}));try{await client.create('2',blocks);}catch(error){assert(error instanceof AcademicApiError&&error.outcomeUnknown);}assert(client.isUncertain());}],
 ['calendar missing CSRF makes no request',async()=>{let calls=0;const client=createCalendarClient(()=> '',async()=>{calls++;return response(draft);});try{await client.create('2',blocks);}catch(error){assert(error instanceof AcademicApiError&&error.status===419);}assert(calls===0&&!client.isUncertain());}],
 ['calendar workspace starts with explicit period selection and no assumed calendar',()=>{const html=renderToStaticMarkup(<CalendarWorkspace academic={createAcademicClient(fetch,()=> '')} client={createCalendarClient(()=> '')} onExpired={()=>{}}/>);assert(html.includes('Calendario institucional')&&html.includes('Selecciona un período')&&!html.includes('Publicar calendario'));}]
];
