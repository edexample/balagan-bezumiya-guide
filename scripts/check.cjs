const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');const root=path.resolve(__dirname,'..'),app=fs.readFileSync(path.join(root,'src','app.js'),'utf8'),D=fs.readFileSync(path.join(root,'data','game.json'),'utf8');const nodes=new Map();let called=[];const node=(id)=>{if(!nodes.has(id))nodes.set(id,{textContent:id==='data'?D:id==='assets'?'{}':'',innerHTML:'',style:{},classList:{toggle(){}},addEventListener(){},querySelectorAll(){return []},querySelector(){return null},hidden:false});return nodes.get(id)};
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
