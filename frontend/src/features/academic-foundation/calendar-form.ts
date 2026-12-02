import {date} from './contracts.js';
import {calendarBlocks,type CalendarBlock} from './calendars.js';

export const emptyBimesters=():CalendarBlock[]=>Array.from({length:4},()=>({kind:'teaching',start_on:'',end_on:'',weeks:[]}));
const dayAfter=(value:string,days=1)=>{const d=new Date(value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
export function orderedCalendarBlocks(blocks:CalendarBlock[]):CalendarBlock[]{
 return blocks.map(block=>({...block,weeks:block.weeks.map(({number,start_on,end_on})=>({number,start_on,end_on}))})).sort((a,b)=>a.start_on.localeCompare(b.start_on));
}
export function generateCalendarWeeks(blocks:CalendarBlock[],period:{start_on:string;end_on:string}):CalendarBlock[]{
 let number=1;
 const generated=orderedCalendarBlocks(blocks).map(block=>{
  try{date(block.start_on);date(block.end_on);}catch{throw new Error('Completa el inicio y fin de cada bimestre e intervalo de gestión.');}
  if(block.start_on>block.end_on||block.start_on<period.start_on||block.end_on>period.end_on)throw new Error('Revisa las fechas: deben estar ordenadas y dentro del período académico.');
  if(block.kind==='management')return {...block,weeks:[]};
  const weeks:CalendarBlock['weeks']=[];let cursor=block.start_on;
  while(cursor<=block.end_on){
   const weekday=new Date(cursor+'T12:00:00Z').getUTCDay();
   if(weekday===0||weekday===6){cursor=dayAfter(cursor);continue;}
   const friday=dayAfter(cursor,5-weekday),end=friday<block.end_on?friday:block.end_on;
   if(number>366)throw new Error('El calendario no puede superar 366 semanas lectivas.');
   weeks.push({number:number++,start_on:cursor,end_on:end});cursor=dayAfter(end);
  }
  if(!weeks.length)throw new Error('Cada bimestre debe incluir al menos un día entre lunes y viernes.');
  return {...block,weeks};
 });
 return prepareCalendar(generated,period);
}
export function calendarGaps(blocks:CalendarBlock[],period:{start_on:string;end_on:string}):{start_on:string;end_on:string}[]{
 try{date(period.start_on);date(period.end_on);for(const b of blocks){date(b.start_on);date(b.end_on);}}catch{return [];}
 const gaps:{start_on:string;end_on:string}[]=[];let cursor=period.start_on;
 for(const block of [...orderedCalendarBlocks(blocks),{start_on:dayAfter(period.end_on),end_on:period.end_on}]){
  if(cursor<block.start_on){const end=dayAfter(block.start_on,-1);let weekday=cursor;while(weekday<=end&&[0,6].includes(new Date(weekday+'T12:00:00Z').getUTCDay()))weekday=dayAfter(weekday);if(weekday<=end)gaps.push({start_on:cursor,end_on:end});}
  if(block.end_on>=cursor)cursor=dayAfter(block.end_on);
 }
 return gaps;
}

export function prepareCalendar(blocks:CalendarBlock[],period:{start_on:string;end_on:string}):CalendarBlock[]{
 if(blocks.filter(block=>block.kind==='teaching').length!==4)throw new Error('Completa exactamente cuatro bimestres lectivos. Puedes añadir intervalos de gestión entre ellos.');
 let previous='',number=1;
 const validDate=(value:string)=>{try{date(value);return true;}catch{return false;}};
 const normalized=blocks.map((block,index)=>{
  const label=`Intervalo ${index+1}`;
  if(!validDate(block.start_on)||!validDate(block.end_on))throw new Error(`${label}: completa las fechas de inicio y fin.`);
  if(block.end_on<block.start_on)throw new Error(`${label}: la fecha de fin no puede ser anterior al inicio.`);
  if(block.start_on<period.start_on||block.end_on>period.end_on)throw new Error(`${label}: las fechas deben estar entre ${period.start_on} y ${period.end_on}, como indica el período académico.`);
  if(previous&&block.start_on<=previous)throw new Error(`${label}: se superpone con el intervalo anterior. Ordénalos por fecha.`);
  previous=block.end_on;
  if(block.kind==='teaching'&&!block.weeks.length)throw new Error(`${label}: añade las semanas lectivas del bimestre.`);
  if(block.kind==='management'&&block.weeks.length)throw new Error(`${label}: un intervalo de gestión no lleva semanas lectivas.`);
  let last='';
  const weeks=block.weeks.map((week,index)=>{
   const prefix=`${label}, semana ${index+1}`;
   if(!validDate(week.start_on)||!validDate(week.end_on))throw new Error(`${prefix}: completa las dos fechas.`);
   if(week.start_on>week.end_on||week.start_on<block.start_on||week.end_on>block.end_on)throw new Error(`${prefix}: revisa el orden de las fechas y los límites del bimestre.`);
   if(last&&week.start_on<=last)throw new Error(`${prefix}: se superpone con la semana anterior.`);
   last=week.end_on;return {...week,number:number++};
  });
  return {...block,weeks};
 });
 if(number>367)throw new Error('El calendario no puede superar 366 semanas lectivas.');
 return calendarBlocks(normalized);
}
