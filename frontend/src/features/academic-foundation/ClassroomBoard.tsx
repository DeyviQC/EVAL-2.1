type Item={id:string;name:string;grade_id?:string};

export function ClassroomBoard({grades,sections,grade,section,onChange,disabled=false}:{grades:Item[];sections:Item[];grade:string;section:string;onChange:(grade:string,section:string)=>void;disabled?:boolean}){
 grades=[...grades].sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));
 sections=[...sections].sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));
 return <fieldset className="vp-classroom-board" disabled={disabled}>
  <legend>Grado y sección</legend>
  {grades.map((row,index)=><div className="vp-classroom-board-row" key={row.id} data-tone={index%4}>
   <strong>{row.name}</strong><div>{sections.filter(item=>item.grade_id===row.id).map(item=><label key={item.id} className={grade===row.id&&section===item.id?'is-selected':''}>
    <input type="radio" name="classroom_choice" required value={`${row.id}:${item.id}`} checked={grade===row.id&&section===item.id} onChange={()=>onChange(row.id,item.id)}/><span>Sección {item.name}</span>
   </label>)}</div>
  </div>)}
  {!grades.length&&<p>No hay grados disponibles.</p>}
 </fieldset>;
}
