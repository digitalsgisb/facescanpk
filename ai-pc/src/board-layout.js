import {productionSection} from './organisation.js';
export const isOfficeGroup=(name,people)=>people[0]?.department?.trim().toUpperCase()==='OFFICE'||name==='OFFICE';
export const teamColumnWeight=team=>team==='N'?.7:1;
export function boardGroupTier(name,people){
  if(isOfficeGroup(name,people))return 0;
  const teams=new Set(people.map(person=>person.team));
  const shifts=['A','B','C','D'].some(team=>teams.has(team));
  return shifts?(teams.has('N')?1:2):teams.has('N')?3:4;
}
// Rank the actual roster, so searching or showing only IN staff does not move groups.
export function orderBoardGroups(groups,roster=groups){
  const members=new Map(roster);
  const plant=name=>name.includes(' / ')?name.split(' / ')[0]:'';
  return [...groups].sort(([a,peopleA],[b,peopleB])=>plant(a).localeCompare(plant(b))||
    boardGroupTier(a,members.get(a)||peopleA)-boardGroupTier(b,members.get(b)||peopleB));
}
// Keep the same A/B/N (or C/D/N) boundaries across shift groups.
export function boardTeams(people){
  const members=new Map();
  for(const person of people){const team=person.team||'Unassigned';if(!members.has(team))members.set(team,[]);members.get(team).push(person);}
  const hasAB=members.has('A')||members.has('B'),hasCD=members.has('C')||members.has('D');
  const names=[...(hasAB?['A','B']:[]),...(hasCD?['C','D']:[]),...(hasAB||hasCD||members.has('N')?['N']:[])];
  for(const name of members.keys())if(!names.includes(name))names.push(name);
  return names.map(name=>[name,members.get(name)||[]]);
}

// An absent Normal team must not donate its column to only the last shift.
export const visibleBoardTeams=people=>boardTeams(people).filter(([team,members],_,teams)=>team!=='N'||members.length||teams.length===1);
// Shift rows keep an empty Normal column, so Team A/B/N boundaries line up down the whole board.
export const rowTeams=(name,people)=>isOfficeGroup(name,people)?[['',people]]:boardTeams(people);

export function boardHeight(groups,{width,cardWidth=204,cardHeight=72,gap=8,padding=8,labelWidth=148,officeLabelWidth=108,minLabel=76,teamHeader=24}){
  return groups.reduce((total,[name,people])=>{
    const office=isOfficeGroup(name,people),teams=rowTeams(name,people);
    const weight=teams.reduce((sum,[team])=>sum+teamColumnWeight(team),0);
    const heights=teams.map(([team,members],index)=>{
      const teamWidth=(width-(office?officeLabelWidth:labelWidth)-2)*(office||width<=620?1:teamColumnWeight(team)/weight);
      const columns=Math.max(1,Math.floor((teamWidth-(office?0:1)-padding*2+gap)/(cardWidth+gap)));
      const cards=members.length?Math.ceil(members.length/columns)*(cardHeight+gap)-gap:16;
      return cards+padding*2+(office?1:teams.length>1?teamHeader:0);
    });
    const height=!office&&width<=620?heights.reduce((sum,height)=>sum+height+1,0):Math.max(0,...heights);
    return total+Math.max(minLabel,height)+(office?1:6);
  },0);
}
export function paginateBoard(groups,dimensions){
  const pages=[];let current=[];
  for(const [name,people] of groups){
    for(const person of people){
      const candidate=current.map(([group,workers])=>[group,[...workers]]);
      if(candidate.at(-1)?.[0]===name)candidate.at(-1)[1].push(person);else candidate.push([name,[person]]);
      if(current.length&&boardHeight(candidate,dimensions)>Math.max(1,dimensions.height)){
        pages.push(current);current=[[name,[person]]];
      }else current=candidate;
    }
  }
  if(current.length)pages.push(current);
  return pages.length?pages:[[]];
}

// The board's left side reads like the plant's manning sheet: one tall "Production" label,
// then a box per section with one row per line. Production groups therefore sit together
// within each plant (office first, then production, then other departments; order kept otherwise).
const boardPlant=name=>name.includes(' / ')?name.split(' / ')[0]:'';
const boardKind=(name,people)=>isOfficeGroup(name,people)?0:productionSection(people[0]||{})?1:2;
export function groupProductionTogether(groups){
  return groups.map((group,index)=>[group,index]).sort(([[a,peopleA],i],[[b,peopleB],j])=>boardPlant(a).localeCompare(boardPlant(b))||boardKind(a,peopleA)-boardKind(b,peopleB)||i-j).map(([group])=>group);
}
// Conversion lines (FC, MF, LM…) each get their own box; any other section (Roll Making)
// lists its lines as rows under one box with the section's name.
export function boardSections(groups){
  const out=[];
  for(const group of groups){
    const [name,people]=group,section=productionSection(people[0]||{});
    if(!section){out.push({kind:'group',group});continue}
    const plant=boardPlant(name),line=people[0].line?.trim()||'Line unassigned';
    let block=out.at(-1);
    if(block?.kind!=='production'||block.plant!==plant){block={kind:'production',plant,clusters:[]};out.push(block)}
    const key=section==='CONVERSION'||line.toUpperCase()===section?line:section;
    let cluster=block.clusters.at(-1);
    if(cluster?.key!==key){cluster={key,rows:[]};block.clusters.push(cluster)}
    cluster.rows.push(group);
  }
  return out;
}
