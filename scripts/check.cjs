const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');const root=path.resolve(__dirname,'..'),app=fs.readFileSync(path.join(root,'src','build-planner.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'src','skill-planner.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'src','app.js'),'utf8'),D=JSON.stringify({...JSON.parse(fs.readFileSync(path.join(root,'data','game.json'),'utf8')),buildRules:JSON.parse(fs.readFileSync(path.join(root,'data','build-rules.json'),'utf8'))});const nodes=new Map();let called=[];const node=(id)=>{if(!nodes.has(id))nodes.set(id,{textContent:id==='data'?D:id==='assets'?'{}':'',innerHTML:'',style:{},classList:{toggle(){}},addEventListener(){},querySelectorAll(){return []},querySelector(){return null},hidden:false});return nodes.get(id)};
const context=vm.createContext({console,document:{getElementById:node,addEventListener(){},querySelectorAll(){return []},body:{classList:{toggle(){}}}},localStorage:{getItem(){return null},setItem(){}},scrollTo(){},requestAnimationFrame(f){f()},matchMedia(){return{matches:true}},window:{},setTimeout(){},clearTimeout(){}});const script=app.replace(/\$\('wikiHero'\)\.innerHTML=[\s\S]*?renderTeam\(\);show\(st\.view\);\s*$/,'');vm.runInContext(script,context);let result=vm.runInContext(`(()=>{let h=HM.get(st.heroes[0]);let opts=affixChoices(h,profile(h),'doozy');if(opts.length!==2)throw Error('Incorrect Doozy '+opts.map(x=>x.label));let all=[];for(let hero of D.heroes){st.heroes[0]=hero.id;st.active=0;for(let n=0;n<=15;n++)for(let phase of n>0&&n<14?['before','after']:['before']){st.round=n;st.phase=phase;renderHero();if(!currentActions.length)throw Error('no action');if(phase==='after'&&[4,9].includes(n)&&(!currentActions.includes('crumpy')||currentActions.includes('shop')))throw Error('boss checkout');if(phase==='after'&&n===12&&!currentActions.includes('guest:doozy'))throw Error('no Doozy')}}st=defaultState();st.round=2;st.phase='after';renderHero();recordAction('shop','Boots of Speed',{kind:'purchase',item:'Boots of Speed'});if(!actionDone('shop'))throw Error('purchase not done');const p=player();p.checks[stageId()+'|heal']=true;let next=nextStep(1);if(next[0]!==3||next[1]!=='before')throw Error('wrong next stage');let state=validated(st);if(state.players[st.heroes[0]].events.length!==1)throw Error('record not persisted');return {heroes:D.heroes.length,doozy:opts.map(x=>x.label),rounds:16,recorded:state.players[st.heroes[0]].events.length};})()`,context);console.log('PASS',result);
// Verify the new automatic scroll targets the next unfinished action and skips completed actions.
let scrollTarget='';const mock=[{dataset:{action:'a'},scrollIntoView(){scrollTarget='a'}},{dataset:{action:'b'},scrollIntoView(){scrollTarget='b'}},{dataset:{action:'c'},scrollIntoView(){scrollTarget='c'}}];node('heroGuide').querySelectorAll=()=>mock;vm.runInContext(`st=defaultState();st.round=1;st.phase='after';currentActions=['a','b','c'];player().checks[stageId()+'|b']=true;goFollowingAction('a')`,context);assert.equal(scrollTarget,'c');console.log('PASS automatic next unfinished action');

// Test startup with both generated asset maps, including WebViews that reject local storage.
for (const file of ['index.html','offline.html']) {
  const html=fs.readFileSync(path.join(root,'docs',file),'utf8');
  const assetText=html.match(/<script id="assets" type="application\/json">([\s\S]*?)<\/script>/)[1];
  const a=JSON.parse(assetText);
  const ids=new Map();
  const n=id=>{if(!ids.has(id))ids.set(id,{id,textContent:id==='data'?D:id==='assets'?assetText:'',innerHTML:'',style:{},classList:{toggle(){}},addEventListener(){},hidden:true});return ids.get(id)};
  let ctx=vm.createContext({console,document:{getElementById:n,addEventListener(){},querySelectorAll(sel){return sel==='main>section'?['team','guide','meta','wiki'].map(n):[]},body:{classList:{toggle(){}}}},localStorage:{getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}},scrollTo(){},window:{},location:{protocol:'https:'},setTimeout(){},clearTimeout(){}});
  vm.runInContext(app,ctx);
  assert(n('counts').innerHTML.includes('3 игрока'));
  assert(n('difficulty').innerHTML.includes('Клоун'));
  assert(n('slots').innerHTML.includes('Legion Commander'));
  assert(!n('team').hidden);
  assert.equal(Object.keys(a).length,801);
  if(file==='index.html') {
    assert(Object.values(a).every(v=>v.startsWith('./assets/images/')&&fs.existsSync(path.join(root,'docs',v))));
    assert(n('slots').innerHTML.includes('./assets/images/'));
  } else {
    assert(Object.values(a).every(v=>v.startsWith('data:image/')));
    assert(n('slots').innerHTML.includes('data:image/'));
  }
  console.log('PASS startup:',file);
}

// Planner regression: all 31 heroes, all 184 distinct souvenirs, hero-specific pools and budgets.
const plannerResult=vm.runInContext(`(()=>{
 const rules=plannerRules(),catalog=[...CATALOG.values()];
 if(Object.keys(rules.heroes).length!==D.heroes.length||Object.keys(rules.souvenirs).length!==D.souvenirs.length||catalog.some(i=>!Object.hasOwn(rules.items,norm(i.name))))throw Error('Incomplete build rules');
 for(const rule of [...Object.values(rules.heroes),...Object.values(rules.souvenirs)])if(rule.features.some(x=>!rules.labels[x])||rule.targets.some(x=>!lookupItem(x)))throw Error('Invalid build rule');
 let tested=new Set(),cases=0,baseCases=0,rel=0;
 function setup(h,s=''){st=defaultState();st.heroes[0]=h.id;st.roles[0]=rawProfiles[h.id][0][0];st.active=0;st.round=2;let p=player(h.id);p.souvenir=s;p.gold=1000;return p}
 function inspect(h,s){let p=setup(h,s),pr=profile(h),ctx=buildContext(h,pr,p),q=queue(h,pr,ctx),r=shoppingCandidates(h,pr,p,shopCap(st.round),ctx);
  if(!q.length||!r.some(i=>fullPrice(i.cost,p)<=p.gold)||!r.some(i=>fullPrice(i.cost,p)<=500))throw Error('Empty early shop '+h.name+' / '+s);
  if(q.some(i=>!permitted(h,i))||r.some(i=>!permitted(h,i)||i.cost>shopCap(st.round)||i.cost<=0))throw Error('Item outside pool / cap '+h.name);
  if(new Set(r.map(x=>x.name)).size!==r.length)throw Error('Duplicate candidates '+h.name);
  if(q.some(isRelic))rel++;
  return {context:ctx,goals:q,rows:r};
 }
 for(const h of D.heroes){inspect(h,'');baseCases++;for(const id of h.souvenirs){inspect(h,id);tested.add(id);cases++;}}
 if(tested.size!==D.souvenirs.length)throw Error('Uncovered souvenirs '+(D.souvenirs.length-tested.size));
 function sample(id,name){let h=HM.get(id),s=D.souvenirs.find(x=>x.name===name);return inspect(h,s.id)}
 let attack=sample('sniper','Drum Magazine'),cast=sample('sniper','Training Scope'),reach=sample('sniper','Flak Bombs');
 let top=r=>r.rows.filter(x=>x.cost<=1000).slice(0,5).map(x=>x.name).join('|');
 if(top(attack)===top(cast)||attack.goals[0].name===cast.goals[0].name||cast.context.rank[0]!=='spell')throw Error('Sniper variants collapse');
 if(top(attack)===top(reach)||!attack.goals.some(i=>i.name==='Ballista')||!cast.goals.some(i=>i.name==='Spell Prism'))throw Error('Missing relic route');
 let gyroA=sample('gyrocopter','Napalm Array'),gyroB=sample('gyrocopter','Rocket Rig');if(top(gyroA)===top(gyroB))throw Error('Gyro variants collapse');
 let pyre=sample('legion_commander','Pyrebrand');if(pyre.context.rank[0]!=='regen'||!pyre.goals.some(i=>i.name==="Giant's Ring"))throw Error('Pyrebrand mechanics lost');
 let h=HM.get('sniper'),p=setup(h,D.souvenirs.find(x=>x.name==='Drum Magazine').id),pr=profile(h),ctx=buildContext(h,pr,p);let b=lookupItem('Ballista'),before=targetRank(b,ctx),cost=remainingCost(b,p);p.owned['n:Dragon Lance']=true;
 let after=targetRank(b,buildContext(h,pr,p)),remaining=remainingCost(b,p),c=shoppingCandidates(h,pr,p,6000);
 if(after<=before||remaining>=cost||c.some(i=>i.name==='Dragon Lance'))throw Error('Inventory adaptation failed');
 if(!c.some(i=>i.name==='Enchanted Quiver'&&i.paths.some(path=>path.includes('Ballista'))))throw Error('Missing next relic component');
 p.owned['n:Power Treads']=true;
 if(!otherOwnedBoot(lookupItem('Phase Boots'),p))throw Error('Duplicate boot detection failed');
 let aff=h.affixes.find(a=>norm(a.ability)===norm(pr.focus.name)&&affixFeatures(a.name,pr).length);if(aff){p.affixes[affixKey(h,aff)]=true;if(!buildContext(h,pr,p).focusAffixes)throw Error('Affix not used')}
 let noMana=D.souvenirs.find(x=>x.name==='Nothl Spear'),owner=D.heroes.find(h=>h.souvenirs.includes(noMana.id));p=setup(owner,noMana.id);ctx=buildContext(owner,profile(owner),p);if(!ctx.noMana||ctx.weights.mana>=0||ctx.weights.mregen>=0)throw Error('Nothl Spear resource reversal not handled');
 return {heroes:baseCases,souvenirs:tested.size,heroSouvenirCombinations:cases,scenariosWithRelics:rel,sniperAttack:top(attack),sniperSpell:top(cast),ballistaRemainingBefore:cost,ballistaRemainingAfter:remaining}
})()`,context);
console.log('PASS contextual planner',plannerResult);

// Skill routes: never spend skill points on Shards, stances or invoked spells.
const skillResult=vm.runInContext(`(()=>{
 let variants=0,earlyCount=0,earlyNames=new Set();
 for(const h of D.heroes){
  for(const sid of ['',...h.souvenirs]){
   st=defaultState();st.heroes[0]=h.id;st.active=0;player(h.id).souvenir=sid;
   const p=skillPlan(h,profile(h)),ranks={};
   const fail=m=>{throw Error(h.name+' / '+sid+': '+m)};
   if(p.steps.length!==(h.id==='invoker'?12:15))fail('incorrect step count');
   for(const s of p.steps){
    if(!s.ability||s.rank!==((ranks[s.key]||0)+1))fail('invalid rank');
    ranks[s.key]=s.rank;
    if(s.key!=='R'&&s.rank>4)fail('too many ordinary ranks');
    if(s.key!=='R'&&s.point<2*s.rank-1)fail('ordinary rank too early');
    if(['Invoked','Innate','Extra'].includes(s.ability.slot))fail('non-spendable ability');
    if(['D','F'].includes(s.ability.slot)&&h.id!=='troll_warlord')fail('extra spell in route');
   }
   if(h.id==='invoker'){
    if(ranks.R||Object.values(ranks).some(x=>x!==4))fail('orb ranks');
   }else if(ranks.R!==(p.extra?4:3))fail('ult ranks');
   if(p.early){if(p.steps[0].key!=='R')fail('early ultimate');earlyCount++;earlyNames.add(sid)}
   else if(h.id!=='invoker'&&p.steps.filter(s=>s.key==='R').map(s=>s.point).join()!=='6,12,15')fail('normal ult placement');
   if(h.id==='muerta'&&p.steps.some(s=>s.ability.name==='Spectral Blast'))fail('shard used as skill');
   if(h.id==='troll_warlord'&&(!ranks.D||!ranks.F||ranks.Q||ranks.E))fail('incorrect shared axes');
   if(h.id==='kez'&&p.groups.some(g=>g.abilities.length!==2))fail('stance pair absent');
   variants++;
  }
 }
 function p(hid,name){st=defaultState();st.heroes[0]=hid;st.active=0;const h=HM.get(hid);player(hid).souvenir=D.souvenirs.find(s=>s.name===name)?.id||'';return skillPlan(h,profile(h))}
 let muerta=p('muerta',''),veil=p('muerta',"Veilwalker's Shroud");
 if(muerta.steps.map(x=>x.key).join('')!=='QE Q E Q R Q E E W W R W W R'.replace(/ /g,''))throw Error('Muerta basic route');
 if(veil.steps[0].ability.name!=='Pierce the Veil'||veil.steps.filter(s=>s.key==='R').length!==4)throw Error('Veil path');
 let mage=p('invoker',"Sadron's Fourfold Splinter"),meteor=p('invoker',"Tarak's Triune Orb");
 if(mage.ordered[0].key!=='Q'||meteor.ordered[0].key!=='E')throw Error('Invoked spell souvenir ignored');
 return {variants,earlyCount,earlySouvenirs:earlyNames.size,muerta:muerta.steps.map(s=>s.key).join(''),veil:veil.steps.map(s=>s.key).join('')}
})()`,context);
console.log('PASS skill builds',skillResult);
