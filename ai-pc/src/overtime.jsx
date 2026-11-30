import React,{useEffect,useRef,useState} from 'react';
import {Search,ArrowDownToLine,Sun,Moon,X} from 'lucide-react';
import {shiftBoardState} from './checksheet-shift.js';

// Each card's strip runs from 06:00 to 10:00 the next day, so Day and overnight shifts both fit unbroken.
const START=6,SPAN=28;
const KL={timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
const clock=value=>new Date(value).toLocaleTimeString('en-GB',KL);
const day=value=>new Date(value).toLocaleDateString('en-GB',{timeZone:'Asia/Kuala_Lumpur',day:'numeric',month:'short'});
const hoursOf=text=>{const [h,m]=text.split(':').map(Number);return h+m/60};
const offset=h=>(h-START+24)%24;
const pct=h=>`${Math.min(h,SPAN)/SPAN*100}%`;
const title=text=>String(text||'').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const sectionOf=e=>(e.production_section||(e.line==='ROLL MAKING'?'ROLL MAKING':'CONVERSION')).trim().toUpperCase();
const divisionOf=e=>`${(e.base||'').trim().toUpperCase()}|${sectionOf(e)}`;
const isProduction=e=>e.active&&(e.department||'').trim().toUpperCase()==='PRODUCTION';
const otOf=e=>e.checksheet_shift?(e.checksheet_shift.overtime?'ot':'no'):'none';

function useNow(){
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{const id=setInterval(()=>setNow(new Date()),30000);return()=>clearInterval(id)},[]);
  return now;
}

const TABS=[
  ['ot','With OT','Working overtime on their current or latest shift.'],
  ['no','No OT','Working normal hours only.'],
  ['none','Not linked','Smart Checksheet has no confirmed shift or team plan for these people. People without a team, and teams whose OT has not been set yet, show here.'],
];
const STATE={active:'On shift',grace:'Shift ending',finished:'Finished'};

function SyncNote({sync}){
  const state=sync?.state||'disabled';
  if(state==='live')return <p className="ot-sync is-live" role="status"><span className="dot green"/>Linked to Smart Checksheet{sync.updatedAt?`, updated ${clock(sync.updatedAt)}`:''}. Refreshes about every 15 seconds.</p>;
  const text={unavailable:'Smart Checksheet is not responding, so OT status is hidden until it reconnects. Check that the Checksheet server is running.',waiting:'Waiting for the first update from Smart Checksheet.',disabled:'Smart Checksheet is not connected. An administrator can link it by following CHECKSHEET-SHIFT-BOARD.md.'}[state];
  return <p className="ot-sync is-off" role="status"><span className="dot amber"/>{text}</p>;
}

function OtBadge({value}){
  if(value===null||value===undefined)return <span className="ot-badge is-unset">OT not set</span>;
  return <span className={'ot-badge '+(value?'is-ot':'is-no')}>{value?'WITH OT':'NO OT'}</span>;
}

// One card per Checksheet line: what was chosen there, its hours on a small strip, and who is on it.
function LineCard({line,people,nowAt,selected,onSelect}){
  const start=clock(line.startAt),end=clock(line.endAt);
  const a=offset(hoursOf(start)),b=a+((hoursOf(end)-hoursOf(start)+24)%24||24);
  const crew=people.filter(e=>line.employeeIds.includes(e.id));
  const inside=crew.filter(e=>e.status==='IN').length;
  const teams=Object.entries(crew.reduce((acc,e)=>({...acc,[e.team||'–']:(acc[e.team||'–']||0)+1}),{})).sort();
  const Icon=line.shift==='Night'?Moon:Sun;
  const done=line.state==='finished';
  return <button type="button" className={'ot-card is-'+line.state+(line.overtime?' is-ot':' is-no')+(selected?' is-selected':'')} aria-pressed={selected} onClick={onSelect}>
    <span className="ot-card-head"><strong className="ot-card-line">{line.line}</strong><OtBadge value={line.overtime}/></span>
    <span className="ot-card-shift"><Icon size={15} aria-hidden="true"/>{line.shift} shift · {day(line.startAt)}</span>
    <span className="ot-card-hours">{start}–{end}</span>
    <span className="ot-card-track" aria-hidden="true">
      <i style={{left:pct(a),width:`calc(${pct(b)} - ${pct(a)})`}}/>
      {!done&&<b style={{left:pct(nowAt)}}/>}
    </span>
    <span className="ot-card-foot">
      <span className={'ot-state is-'+line.state}>{done?`Finished ${clock(line.greyAt)}`:STATE[line.state]}</span>
      <span>{crew.length} {crew.length===1?'person':'people'}{!done&&crew.length?`, ${inside} clocked in`:''}</span>
    </span>
    {teams.length>0&&<span className="ot-card-teams">{teams.map(([t,n])=><span key={t}>{t==='–'?'No team':'Team '+t} <b>{n}</b></span>)}</span>}
  </button>;
}

function TeamPlan({plan}){
  return <p className="ot-plan-strip"><span className="ot-plan-name">{title(plan.section)} team plan</span>
    {plan.teams.map(t=><span key={t.shift} className="ot-plan-team">{t.shift==='Day'?<Sun size={14} aria-hidden="true"/>:<Moon size={14} aria-hidden="true"/>}{t.shift}: Team {t.team}<OtBadge value={t.overtime}/>{t.start&&<small>{t.start}–{t.end}</small>}</span>)}
  </p>;
}

function LineBoard({lines,rotations,people,now,selected,onSelect}){
  const nowAt=offset(hoursOf(clock(now)));
  const plants=[...new Set([...lines.map(l=>l.base),...rotations.map(r=>r.base)])].sort();
  if(!plants.length)return <section className="card ot-empty"><h2>No line shifts yet</h2><p>Start a shift in Smart Checksheet and select its people. Each line then gets a card here showing its shift and OT.</p></section>;
  // Lines still running come first, then finished ones, each in line order.
  const order=l=>(l.state==='finished'?1:0);
  return plants.map(base=>{
    const mine=lines.filter(l=>l.base===base).sort((x,y)=>order(x)-order(y)||x.line.localeCompare(y.line,undefined,{numeric:true}));
    return <section className="ot-plant" key={base} aria-label={title(base)}>
      <h2>{title(base)}</h2>
      {rotations.filter(r=>r.base===base).map(plan=><TeamPlan key={plan.section} plan={plan}/>)}
      {mine.length?<div className="ot-cards">{mine.map(line=><LineCard key={line.base+line.section+line.line} line={line} people={people} nowAt={nowAt} selected={selected?.shiftId===line.shiftId} onSelect={()=>onSelect(selected?.shiftId===line.shiftId?null:line)}/>)}</div>
        :<p className="ot-plant-empty">No line in {title(base)} has a shift from Smart Checksheet in the last 14 days.</p>}
    </section>;
  });
}

export default function OvertimeStatus({employees,rotations=[],lines=[],sync,exportCsv}){
  const now=useNow();
  const people=employees.filter(isProduction);
  const [tab,setTab]=useState(()=>people.some(e=>otOf(e)==='ot')?'ot':'no');
  const [plant,setPlant]=useState('all'),[section,setSection]=useState('all'),[team,setTeam]=useState('all'),[search,setSearch]=useState('');
  const [line,setLine]=useState(null);
  const list=useRef(null);
  const chosen=line&&lines.find(l=>l.shiftId===line.shiftId);
  const plants=[...new Set(people.map(e=>e.base).filter(Boolean))].sort();
  const sections=[...new Set(people.map(sectionOf))].sort();
  const teams=[...new Set(people.map(e=>e.team).filter(Boolean))].sort();
  // A chosen line card shows exactly its crew; otherwise the tabs and filters apply.
  const scoped=chosen?people.filter(e=>chosen.employeeIds.includes(e.id))
    :people.filter(e=>(plant==='all'||e.base===plant)&&(section==='all'||sectionOf(e)===section)&&(team==='all'||e.team===team));
  const count=key=>scoped.filter(e=>otOf(e)===key).length;
  const q=search.toLowerCase();
  const rows=scoped.filter(e=>(chosen||otOf(e)===tab)&&[e.id,e.name,e.nickname,e.line].some(v=>String(v||'').toLowerCase().includes(q)))
    .sort((a,b)=>divisionOf(a).localeCompare(divisionOf(b))||String(a.team||'').localeCompare(String(b.team||''))||String(a.name||'').localeCompare(String(b.name||'')));
  const total=scoped.length||1;
  const hours=s=>s?`${clock(s.startAt)}–${clock(s.endAt)}`:'—';
  const select=next=>{setLine(next);setSearch('');if(next)requestAnimationFrame(()=>list.current?.scrollIntoView({behavior:'smooth',block:'start'}))};
  const exportRows=()=>exportCsv(rows.map(e=>{const s=e.checksheet_shift;return {ID:e.id,Name:e.name,Plant:e.base||'',Section:sectionOf(e),Line:e.line||'',Team:e.team||'',
    Shift:s?.shift||'',OT:s?(s.shift==='Normal'?'Normal hours':s.overtime?'WITH OT':'NO OT'):'Not linked',Hours:hours(s),Now:shiftBoardState(e).label,Clock:e.status||''}}),'ot-status-'+(chosen?chosen.line:tab)+'.csv');

  return <div className="ot-page">
    <SyncNote sync={sync}/>
    <LineBoard lines={lines} rotations={rotations} people={people} now={now} selected={chosen} onSelect={select}/>
    <section ref={list} className="card face-page ot-people" aria-label="People by OT status">
      {chosen?<div className="ot-chosen"><div><strong>{chosen.line} · {chosen.shift} shift · {day(chosen.startAt)}</strong><span>People selected for this shift in Smart Checksheet.</span></div><OtBadge value={chosen.overtime}/><button className="secondary" onClick={()=>select(null)}><X size={15}/>Show everyone</button></div>
      :<><div className="face-meter" aria-hidden="true">{TABS.map(([key])=><i key={key} className={'is-'+key} style={{flexGrow:count(key)/total}}/>)}</div>
        <div className="face-tabs" role="tablist" aria-label="OT status">{TABS.map(([key,text])=><button key={key} role="tab" aria-selected={tab===key} className={'face-tab is-'+key+(tab===key?' is-current':'')} onClick={()=>setTab(key)}><strong>{count(key)}</strong><span>{text}</span></button>)}</div>
        <p className="face-help">{TABS.find(([key])=>key===tab)[2]}</p></>}
      <div className="face-toolbar">
        <label className="people-search"><Search size={17} aria-hidden="true"/><input aria-label="Search this list" placeholder="Search name, ID or line" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        {!chosen&&<div className="people-selects">
          {plants.length>1&&<select aria-label="Plant" className={plant!=='all'?'is-set':''} value={plant} onChange={e=>setPlant(e.target.value)}><option value="all">All plants</option>{plants.map(p=><option key={p}>{p}</option>)}</select>}
          {sections.length>1&&<select aria-label="Section" className={section!=='all'?'is-set':''} value={section} onChange={e=>setSection(e.target.value)}><option value="all">All sections</option>{sections.map(s=><option key={s} value={s}>{title(s)}</option>)}</select>}
          <select aria-label="Team" className={team!=='all'?'is-set':''} value={team} onChange={e=>setTeam(e.target.value)}><option value="all">All teams</option>{teams.map(t=><option key={t} value={t}>Team {t}</option>)}</select>
        </div>}
        <button className="secondary" disabled={!rows.length} onClick={exportRows}><ArrowDownToLine size={15}/>Export CSV</button>
      </div>
      {rows.length?<div className="table-wrap"><table><thead><tr><th>ID</th><th>Name</th><th>Division</th><th>Line and team</th><th>Shift</th><th>Hours</th><th>Now</th></tr></thead><tbody>{rows.map(e=>{const s=e.checksheet_shift,board=shiftBoardState(e);return <tr key={e.id}>
        <td>{e.id}</td><td>{e.name}</td><td>{title(sectionOf(e))} · {title(e.base)}</td>
        <td>{[e.line,e.team&&'Team '+e.team].filter(Boolean).join(', ')||'—'}</td>
        <td>{s?<span className="ot-shift">{s.shift==='Night'?<Moon size={14}/>:<Sun size={14}/>}{s.shift}{s.source==='rotation'?'':` · ${s.line}`}<OtBadge value={s.overtime}/></span>:'—'}</td>
        <td>{hours(s)}</td>
        <td><span className={'ot-state is-'+(s?.state||'none')}>{board.label||'—'}</span><small className="ot-clock">{e.status==='IN'?'Clocked in':'Clocked out'}</small></td>
      </tr>})}</tbody></table></div>
        :<p className="face-empty">{search?'No one in this list matches your search.':chosen?'None of the people selected for this shift are active production employees in Attendance.':'No one in this list.'}</p>}
    </section>
  </div>;
}
