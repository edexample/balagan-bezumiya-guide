// Editorial skill routes for the event. Numbers denote spent skill points, not rounds
// or guaranteed hero levels. Special groups mirror shared ranks in the game.
const skillPriorities={
 arc_warden:'EQW',axe:'EQW',bex:'QEW',crystal_maiden:'QWE',
 dark_seer:'WQE',dawnbreaker:'QEW',dazzle:'EQW',gyrocopter:'EQW',
 hoodwink:'QWE',invoker:'EWQ',keeper_of_the_light:'QEW',kez:'QEW',
 kunkka:'WQE',largo:'EWQ',legion_commander:'WEQ',lina:'QEW',
 marci:'EWQ',mars:'WQE',mirana:'QEW',muerta:'QEW',oracle:'EQW',
 shredder:'QWE',snapfire:'EQW',sniper:'WEQ',spirit_breaker:'EQW',
 techies:'QEW',troll_warlord:'WDF',ursa:'EWQ',venomancer:'EQW',
 void_spirit:'EWQ',windrunner:'WQE'
};
const skillUtilityEarly=new Set(['arc_warden','crystal_maiden','dark_seer','dawnbreaker','dazzle','hoodwink','keeper_of_the_light','legion_commander','marci','mars','oracle','shredder','spirit_breaker','void_spirit','windrunner']);
const orbFocus={
 invoker_cold_snap_dc:'QEW',invoker_ghost_walk:'WQE',invoker_tornado_dc:'WQE',
 invoker_emp_dc:'WEQ',invoker_alacrity:'EWQ',invoker_chaos_meteor_dc:'EWQ',
 invoker_sun_strike_dc:'EQW',invoker_forge_spirit:'EQW',
 invoker_ice_wall:'QEW',invoker_deafening_blast:'EWQ'
};
// A souvenir can reference multiple abilities, or an interaction rather than the
// spell that should be maxed first. These rules override simple text matching.
const souvenirSkillOverrides={
 'Rage Band':'DWF',"Berserker's Kit":'FWD','Trick Hatchets':'WDF',
 'Deadeye Flintlocks':'QEW',"Veilwalker's Shroud":'EQW',
 'Drum Magazine':'WEQ','Flak Bombs':'QWE','Training Scope':'QWE',
 'Napalm Array':'EQW','Rocket Rig':'QEW','Smoldering Soul':'EQW',
 'Dragon Wings':'QEW','Splintered Bolt':'QEW',
 'Pyrebrand':'WEQ'
};
function skillGroups(h){
 const bySlot=s=>h.abilities.filter(a=>a.slot===s);
 if(h.id==='troll_warlord')return ['W','D','F','R'].map(k=>({key:k,abilities:k==='W'?[...bySlot('W'),...bySlot('E')]:bySlot(k)}));
 const slots=h.id==='invoker'?['Q','W','E']:['Q','W','E','R'];
 return slots.map(k=>({key:k,abilities:bySlot(k)}));
}
function skillGroupFor(groups,a){return a&&groups.find(g=>g.abilities.some(x=>x.id===a.id))}
function skillPlan(h,pr){
 const groups=skillGroups(h),ordinary=groups.filter(g=>g.key!=='R'),ultimate=groups.find(g=>g.key==='R');
 const base=skillPriorities[h.id],s=pr.s,desc=s?.text||'';
 const focus=skillGroupFor(groups,pr.focus);
 let keys=base;
 if(s&&souvenirSkillOverrides[s.name]){const o=souvenirSkillOverrides[s.name];if([...o].every(k=>ordinary.some(g=>g.key===k)))keys=o}
 else if(h.id==='invoker'&&s&&orbFocus[pr.focus.id])keys=orbFocus[pr.focus.id];
 else if(s&&focus&&focus.key!=='R'&&norm(desc).includes(norm(pr.focus.name)))keys=focus.key+base.replace(focus.key,'');
 const ordered=[...keys].map(k=>ordinary.find(g=>g.key===k));
 const early=!!(ultimate&&s&&/можно изучить на первом уровне/i.test(desc)&&ultimate.abilities.some(a=>norm(desc).includes(norm(a.name))));
 const extra=early&&/максимальный уровень повышается на 1/i.test(desc);
 const ultimatePoints=ultimate?(early?(extra?[1,6,12,15]:[1,6,12]):[6,12,15]):[];
 const balanced=skillUtilityEarly.has(h.id);
 // Standard point allocation (4/4/4 + 3 in the event). Utility routes
 // learn the third skill once early, rather than delaying it until point 10.
 let pattern=balanced?[0,1,0,2,0,0,1,1,1,2,2,2]:[0,1,0,1,0,0,1,1,2,2,2,2];
 if(h.id==='invoker')pattern=[0,1,2,0,0,1,0,1,1,2,2,2];
 const rank={},steps=[];
 const total=ultimate?15:12;
 for(let i=1,j=0;i<=total;i++){
  let g;
  if(ultimatePoints.includes(i))g=ultimate;
  else g=ordered[pattern[j++]];
  rank[g.key]=(rank[g.key]||0)+1;
  // For shared stance groups, select the souvenir's named variant as the
  // displayed icon, but both receive the same rank.
  const preferred=g.abilities.find(a=>s&&norm(desc).includes(norm(a.name)))||g.abilities[0];
  steps.push({point:i,key:g.key,rank:rank[g.key],ability:preferred,group:g});
 }
 return {groups,ordered,steps,early,extra,ultimate,ultimatePoints,
  focus:pr.focus,invoker:h.id==='invoker'};
}
