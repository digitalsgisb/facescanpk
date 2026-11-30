import React,{useEffect,useState} from 'react';
import {Search,ArrowDownToLine,Sun,Moon,Clock3} from 'lucide-react';
import {shiftBoardState} from './checksheet-shift.js';

// The strip runs from 06:00 to 10:00 the next day, so a Day shift and an overnight shift both fit unbroken.
const START=6,SPAN=28;
const TICKS=[6,9,12,15,18,21,24,27,34];
const KL={timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',hourCycle:'h23'};
const clock=value=>new Date(value).toLocaleTimeString('en-GB',KL);
const hoursOf=text=>{const [h,m]=text.split(':').map(Number);return h+m/60};
const offset=h=>(h-START+24)%24;
const pct=h=>`${Math.min(h,SPAN)/SPAN*100}%`;
const title=text=>String(text||'').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
const sectionOf=e=>(e.production_section||(e.line==='ROLL MAKING'?'ROLL MAKING':'CONVERSION')).trim().toUpperCase();
const divisionOf=e=>`${(e.base||'').trim().toUpperCase()}|${sectionOf(e)}`;
const isProduction=e=>e.active&&(e.department||'').trim().toUpperCase()==='PRODUCTION';
const otOf=e=>e.checksheet_shift?(e.checksheet_shift.overtime?'ot':'no'):'none';

// A working window as positions on the strip; an end at or before the start runs into the next day.
function span(start,end){
  const a=offset(start),length=(end-start+24)%24||24;
  return {a,b:a+length};
}
const covers=({a,b},now)=>(now>=a&&now<b)||(now+24>=a&&now+24<b);

function useNow(){
  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{const id=setInterval(()=>setNow(new Date()),30000);return()=>clearInterval(id)},[]);
  return now;
}

const TABS=[
  ['ot','With OT','Working overtime on their current or latest shift.'],
  ['no','No OT','Working normal hours only.'],
  ['none','Not linked','Smart Checksheet has no confirmed shift or team plan for these people. Teams C and D, and teams whose OT has not been set yet, show here.'],
];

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

function Row({icon:Icon,name,detail,overtime,window,people,nowAt}){
  const live=window&&covers(window,nowAt);
  const inside=people.filter(e=>e.status==='IN').length;
  return <div className={'ot-row'+(live?' is-now':'')}>
    <div className="ot-row-label">
      <Icon size={16} aria-hidden="true"/>
      <div><strong>{name}</strong><small>{detail}{people.length?` · ${inside} of ${people.length} clocked in`:''}</small></div>
      <OtBadge value={overtime}/>
    </div>
    <div className="ot-track" aria-hidden="true">
      {window?<span className={'ot-bar '+(overtime?'is-ot':'is-no')} style={{left:pct(window.a),width:`calc(${pct(window.b)} - ${pct(window.a)})`}}/>
        :<span className="ot-bar-missing">Set this team’s OT in Smart Checksheet</span>}
    </div>
  </div>;
}

function Timeline({divisions,now}){
  const nowAt=offset(hoursOf(clock(now)));
  return <section className="card ot-plan" aria-label="Shift plan by division">
    <div className="ot-axis" aria-hidden="true">
      <span/>
      <div className="ot-track">
        {TICKS.map(t=><i key={t} style={{left:pct(t-START)}}>{String(t%24).padStart(2,'0')}:00</i>)}
        <b className="ot-now-label" style={{left:pct(nowAt)}}>Now {clock(now)}</b>
      </div>
    </div>
    <div className="ot-divisions" style={{'--now':pct(nowAt)}}>
      {divisions.map(d=><div className="ot-division" key={d.key}>
        <h2>{title(d.section)} · {title(d.base)}</h2>
        {d.rows.length?d.rows.map(r=><Row key={r.key} {...r} nowAt={nowAt}/>)
          :<p className="ot-division-empty">No team plan or confirmed shift from Smart Checksheet for this division.</p>}
      </div>)}
    </div>
  </section>;
}

// Builds one row per working group: the planned Day and Night teams, then each confirmed line shift still on.
function buildDivisions(people,rotations){
  const keys=new Set([...rotations.map(r=>`${r.base}|${r.section}`),...people.map(divisionOf)]);
  return [...keys].sort().map(key=>{
    const [base,section]=key.split('|');
    const members=people.filter(e=>divisionOf(e)===key);
    const plan=rotations.find(r=>`${r.base}|${r.section}`===key);
    const rows=(plan?.teams||[]).map(t=>({key:t.shift,icon:t.shift==='Day'?Sun:Moon,name:`${t.shift} · Team ${t.team}`,
      detail:t.start?`${t.start}–${t.end}`:'Hours depend on OT',overtime:t.overtime,
      window:t.start?span(hoursOf(t.start),hoursOf(t.end)):null,people:members.filter(e=>e.team===t.team&&e.checksheet_shift?.source==='rotation')}));
    const confirmed=new Map();
    members.filter(e=>e.checksheet_shift&&e.checksheet_shift.source!=='rotation'&&e.checksheet_shift.state!=='finished').forEach(e=>{
      const s=e.checksheet_shift,id=s.shiftId||s.line+s.startAt;
      if(!confirmed.has(id))confirmed.set(id,{shift:s,people:[]});
      confirmed.get(id).people.push(e);
    });
    [...confirmed.entries()].sort((x,y)=>x[1].shift.line.localeCompare(y[1].shift.line)).forEach(([id,{shift:s,people:group}])=>{
      const start=clock(s.startAt),end=clock(s.endAt);
      rows.push({key:id,icon:s.shift==='Night'?Moon:Clock3,name:`Line ${s.line} · ${s.shift}`,detail:`Confirmed shift ${start}–${end}`,overtime:s.overtime,
        window:span(hoursOf(start),hoursOf(end)),people:group});
    });
    return {key,base,section,rows};
  });
}

export default function OvertimeStatus({employees,rotations=[],sync,exportCsv}){
  const now=useNow();
  const people=employees.filter(isProduction);
  const [tab,setTab]=useState(()=>people.some(e=>otOf(e)==='ot')?'ot':'no');
  const [plant,setPlant]=useState('all'),[section,setSection]=useState('all'),[team,setTeam]=useState('all'),[search,setSearch]=useState('');
  const plants=[...new Set(people.map(e=>e.base).filter(Boolean))].sort();
  const sections=[...new Set(people.map(sectionOf))].sort();
  const teams=[...new Set(people.map(e=>e.team).filter(Boolean))].sort();
  const scoped=people.filter(e=>(plant==='all'||e.base===plant)&&(section==='all'||sectionOf(e)===section)&&(team==='all'||e.team===team));
  const count=key=>scoped.filter(e=>otOf(e)===key).length;
  const q=search.toLowerCase();
  const rows=scoped.filter(e=>otOf(e)===tab&&[e.id,e.name,e.nickname,e.line].some(v=>String(v||'').toLowerCase().includes(q)))
    .sort((a,b)=>divisionOf(a).localeCompare(divisionOf(b))||String(a.team||'').localeCompare(String(b.team||''))||String(a.name||'').localeCompare(String(b.name||'')));
  const help=TABS.find(([key])=>key===tab)[2];
  const total=scoped.length||1;
  const hours=s=>s?`${clock(s.startAt)}–${clock(s.endAt)}`:'—';
  const exportRows=()=>exportCsv(rows.map(e=>{const s=e.checksheet_shift;return {ID:e.id,Name:e.name,Plant:e.base||'',Section:sectionOf(e),Line:e.line||'',Team:e.team||'',
    Shift:s?.shift||'',OT:s?(s.shift==='Normal'?'Normal hours':s.overtime?'WITH OT':'NO OT'):'Not linked',Hours:hours(s),Now:shiftBoardState(e).label,Clock:e.status||''}}),'ot-status-'+tab+'.csv');

  return <div className="ot-page">
    <SyncNote sync={sync}/>
    <Timeline divisions={buildDivisions(people,rotations)} now={now}/>
    <section className="card face-page ot-people" aria-label="People by OT status">
      <div className="face-meter" aria-hidden="true">{TABS.map(([key])=><i key={key} className={'is-'+key} style={{flexGrow:count(key)/total}}/>)}</div>
      <div className="face-tabs" role="tablist" aria-label="OT status">{TABS.map(([key,text])=><button key={key} role="tab" aria-selected={tab===key} className={'face-tab is-'+key+(tab===key?' is-current':'')} onClick={()=>setTab(key)}><strong>{count(key)}</strong><span>{text}</span></button>)}</div>
      <p className="face-help">{help}</p>
      <div className="face-toolbar">
        <label className="people-search"><Search size={17} aria-hidden="true"/><input aria-label="Search this list" placeholder="Search name, ID or line" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <div className="people-selects">
          {plants.length>1&&<select aria-label="Plant" className={plant!=='all'?'is-set':''} value={plant} onChange={e=>setPlant(e.target.value)}><option value="all">All plants</option>{plants.map(p=><option key={p}>{p}</option>)}</select>}
          {sections.length>1&&<select aria-label="Section" className={section!=='all'?'is-set':''} value={section} onChange={e=>setSection(e.target.value)}><option value="all">All sections</option>{sections.map(s=><option key={s} value={s}>{title(s)}</option>)}</select>}
          <select aria-label="Team" className={team!=='all'?'is-set':''} value={team} onChange={e=>setTeam(e.target.value)}><option value="all">All teams</option>{teams.map(t=><option key={t} value={t}>Team {t}</option>)}</select>
        </div>
        <button className="secondary" disabled={!rows.length} onClick={exportRows}><ArrowDownToLine size={15}/>Export CSV</button>
      </div>
      {rows.length?<div className="table-wrap"><table><thead><tr><th>ID</th><th>Name</th><th>Division</th><th>Line and team</th><th>Shift</th><th>Hours</th><th>Now</th></tr></thead><tbody>{rows.map(e=>{const s=e.checksheet_shift,board=shiftBoardState(e);return <tr key={e.id}>
        <td>{e.id}</td><td>{e.name}</td><td>{title(sectionOf(e))} · {title(e.base)}</td>
        <td>{[e.line,e.team&&'Team '+e.team].filter(Boolean).join(', ')||'—'}</td>
        <td>{s?<span className="ot-shift">{s.shift==='Night'?<Moon size={14}/>:<Sun size={14}/>}{s.shift}{s.source==='rotation'?'':` · ${s.line}`}</span>:'—'}</td>
        <td>{hours(s)}</td>
        <td><span className={'ot-state is-'+(s?.state||'none')}>{board.label||'—'}</span><small className="ot-clock">{e.status==='IN'?'Clocked in':'Clocked out'}</small></td>
      </tr>})}</tbody></table></div>
        :<p className="face-empty">{search?'No one in this list matches your search.':'No one in this list.'}</p>}
    </section>
  </div>;
}
