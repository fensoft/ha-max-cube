import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Localizer,english,resolveLanguage,validateCatalog} from '../frontend/max-localize.js';

test('locale resolution preserves HA variants, normalizes separators and falls back safely',()=>{
  assert.equal(resolveLanguage('PT_br'),'pt-BR');
  assert.equal(resolveLanguage('zh_Hant'),'zh-Hant');
  assert.equal(resolveLanguage('fr-CA'),'fr');
  assert.equal(resolveLanguage('xx-YY'),'en');
  assert.equal(resolveLanguage(null),'en');
});

test('localizers interpolate text safely, select plurals and remain independent',async()=>{
  const loadCatalog=async language=>language==='fr'?{'Update {name}?':'Mettre à jour {name} ?','{count} devices':{one:'{count} appareil',other:'{count} appareils'}}:{};
  const fr=new Localizer({loadCatalog}),en=new Localizer();
  await fr.setLanguage('fr');
  assert.equal(fr.t('Update {name}?',{name:'<img onerror=alert(1)>'}),'Mettre à jour <img onerror=alert(1)> ?');
  assert.equal(fr.html('Update {name}?',{name:'<img onerror=alert(1)>'}),'Mettre à jour &lt;img onerror=alert(1)&gt; ?');
  assert.equal(fr.t('{count} devices',{count:1}),'1 appareil');
  assert.equal(fr.t('{count} devices',{count:3}),'3 appareils');
  assert.equal(en.t('Update {name}?',{name:'Cube'}),'Update Cube?');
  assert.equal(fr.t('Not translated'),'Not translated');
  assert.equal(english('Keep {name}',{name:'$& {other}'}),'Keep $& {other}');
});

test('locale load races and failures cannot replace newer choices',async()=>{
  const pending=new Map();const localizer=new Localizer({loadCatalog:language=>new Promise((resolve,reject)=>pending.set(language,{resolve,reject}))});
  let notifications=0;const unsubscribe=localizer.subscribe(()=>notifications++);
  const french=localizer.setLanguage('fr'),arabic=localizer.setLanguage('ar');
  pending.get('ar').resolve({'Devices':'الأجهزة'});await arabic;
  pending.get('fr').resolve({'Devices':'Appareils'});await french;
  assert.equal(localizer.language,'ar');assert.equal(localizer.direction,'rtl');assert.equal(localizer.t('Devices'),'الأجهزة');
  const german=localizer.setLanguage('de');pending.get('de').reject(Error('offline'));await german;
  assert.equal(localizer.t('Devices'),'Devices');assert.equal(localizer.direction,'ltr');
  unsubscribe();const before=notifications;await localizer.setLanguage('en');assert.equal(notifications,before);
});

test('literal newline escapes cannot leak into labels, while real multiline text is preserved',async()=>{
  assert.throws(()=>validateCatalog({Devices:'Devices'},{Devices:'Appareils\\n'}),/escaped newline/i);
  assert.throws(()=>validateCatalog({Devices:'Devices'},{Devices:{one:'Appareil',other:'Appareils\\n'}}),/escaped newline/i);
  assert.equal(validateCatalog({Details:'Details'},{Details:'Ligne 1\nLigne 2'}),true);
  const localizer=new Localizer({loadCatalog:async()=>({Devices:'Appareils\\n',Details:'Ligne 1\nLigne 2'})});
  await localizer.setLanguage('fr');
  assert.equal(localizer.t('Devices'),'Devices');
  assert.equal(localizer.t('Details'),'Ligne 1\nLigne 2');
});

test('catalog validation rejects malformed values, extra keys and changed placeholders',()=>{
  const source={'Update {name}?':'Update {name}?','Unknown':'Unknown'};
  assert.throws(()=>validateCatalog(source,{'Update {name}?':'Modifier {device} ?','Unknown':'Inconnu'}),/placeholder/i);
  assert.throws(()=>validateCatalog(source,{'Update {name}?':'Modifier {name} ?','Unknown':12}),/string|message/i);
  assert.throws(()=>validateCatalog(source,{'Update {name}?':'Modifier {name} ?','Unknown':'Inconnu','extra':'extra'}),/extra/i);
  assert.throws(()=>validateCatalog(source,{'Unknown':'Inconnu'}),/missing/i);
  assert.equal(validateCatalog(source,{'Update {name}?':'Modifier {name} ?','Unknown':'Inconnu'}),true);
});

test('same-language loads can retry after rejection and concurrent retries share the request',async()=>{
  let calls=0,resolveRetry;
  const localizer=new Localizer({loadCatalog:()=>{calls++;return calls===1?Promise.reject(Error('offline')):new Promise(resolve=>{resolveRetry=resolve;});}});
  await localizer.setLanguage('fr');assert.equal(localizer.t('Devices'),'Devices');
  const retried=localizer.setLanguage('fr'),shared=localizer.setLanguage('fr');
  assert.equal(calls,2);assert.equal(retried,shared);
  resolveRetry({Devices:'Appareils'});await retried;
  assert.equal(localizer.t('Devices'),'Appareils');await localizer.setLanguage('fr');assert.equal(calls,2);
});

test('invalid loaded message text falls back to English without blanking labels',async()=>{
  const values=['','   ',12,[],{}, {one:'Appareil'}, {other:''}, {one:12,other:'Appareils'}, {invalid:'Invalide',other:'Appareils'}];
  for(const value of values){
    const localizer=new Localizer({loadCatalog:async()=>({Devices:value})});await localizer.setLanguage('fr');
    assert.equal(localizer.t('Devices'),'Devices',JSON.stringify(value));
  }
  const localizer=new Localizer({loadCatalog:async()=>({'Update {name}?':{one:'Modifier {wrong} ?',other:'Modifier {name} ?'}})});await localizer.setLanguage('fr');
  assert.equal(localizer.t('Update {name}?',{name:'Cube',count:2}),'Update Cube?');
});

test('Persian and Bengali plurals use numeric counts before locale-formatted interpolation',async()=>{
  for(const language of ['fa','bn']){
    const localizer=new Localizer({loadCatalog:async()=>({'{count} devices':{one:'ONE {count}',other:'OTHER {count}'},'Value {value}: {name}':'Value {value}: {name}'})});
    await localizer.setLanguage(language);
    const format=new Intl.NumberFormat(language,{maximumFractionDigits:20});
    assert.equal(localizer.t('{count} devices',{count:1}),'ONE '+format.format(1));
    assert.equal(localizer.t('{count} devices',{count:2}),'OTHER '+format.format(2));
    assert.equal(localizer.html('Value {value}: {name}',{value:1234.56789,name:'<img onerror=alert(1)>'}),'Value '+format.format(1234.56789)+': &lt;img onerror=alert(1)&gt;');
    assert.equal(localizer.t('Value {value}: {name}',{value:'0123.450',name:'Cube'}),'Value 0123.450: Cube');
  }
  assert.equal(english('Value {value}',{value:1234.56789}),'Value 1234.56789');
});

test('default catalog loads back off after network failure and cache successful recovery',async()=>{
  const originalFetch=globalThis.fetch,originalNow=Date.now;let time=originalNow(),calls=0;
  try{
    Date.now=()=>time;
    globalThis.fetch=async()=>{calls++;if(calls===1)throw Error('offline');return {ok:true,json:async()=>({Devices:'Geräte'})};};
    const localizer=new Localizer();await localizer.setLanguage('de');
    await localizer.setLanguage('de');await new Localizer().setLanguage('de');assert.equal(calls,1);
    time+=30001;await localizer.setLanguage('de');assert.equal(calls,2);assert.equal(localizer.t('Devices'),'Geräte');
    await localizer.setLanguage('en');await localizer.setLanguage('de');assert.equal(calls,2);
  }finally{globalThis.fetch=originalFetch;Date.now=originalNow;}
});
