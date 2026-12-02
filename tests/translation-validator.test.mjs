import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {LANGUAGES} from '../frontend/max-languages.js';
import {extractMarkupMessages,validateTranslatedContent} from '../scripts/check-translations.mjs';

test('collects explicit markup messages from raw and escaped JavaScript strings',()=>{
 const source='const view="<button data-i18n=\\"Flash &amp; verify\\">Flash</button>";\n'+
   '`<progress data-i18n-aria-label="Flash and verification progress"></progress>`';
 assert.deepEqual([...extractMarkupMessages(source)].sort(),['Flash & verify','Flash and verification progress']);
});
test('rejects copied English prose even when many short labels differ',()=>{
 const source=Object.fromEntries(Array.from({length:30},(_,i)=>['Label '+i,'Label '+i]));
 source['Disconnect all power and open the Cube case.']='Disconnect all power and open the Cube case.';
 const translated=Object.fromEntries(Object.keys(source).map(key=>[key,'Traduction '+key]));
 translated['Disconnect all power and open the Cube case.']='Disconnect all power and open the Cube case.';
 assert.throws(()=>validateTranslatedContent(source,translated,'fr'),/Untranslated English prose/);
});
test('permits shared short labels, technical identifiers and English variants',()=>{
 const source={'Radio':'Radio','MQTT':'MQTT','CUBE_BL.bin':'CUBE_BL.bin'};
 assert.doesNotThrow(()=>validateTranslatedContent(source,source,'fr'));
 assert.doesNotThrow(()=>validateTranslatedContent({'Keep this complete English sentence for the user.':'Keep this complete English sentence for the user.'},{'Keep this complete English sentence for the user.':'Keep this complete English sentence for the user.'},'en-GB'));
});
test('rejects a catalog mostly made of copied English short labels',()=>{
 const source=Object.fromEntries(Array.from({length:100},(_,i)=>['Label '+i,'Label '+i]));
 const translated={...source};for(let i=0;i<20;i++)translated['Label '+i]='Traduction '+i;
 assert.throws(()=>validateTranslatedContent(source,translated,'fr'),/substantial translated content/);
});

test('plural objects and whitespace cannot disguise copied English instructions',()=>{
 const message='Disconnect all power and open the Cube case.';
 const source={[message]:message};
 assert.throws(()=>validateTranslatedContent(source,{[message]:{other:message}},'fr'),/Untranslated English prose/);
 assert.throws(()=>validateTranslatedContent(source,{[message]:{one:'Débranchez le Cube.',other:'  DISCONNECT ALL POWER\nAND OPEN THE CUBE CASE.  '}},'fr'),/Untranslated English prose/);
 assert.doesNotThrow(()=>validateTranslatedContent(source,{[message]:{one:'Débranchez le Cube et ouvrez son boîtier.',other:'Débranchez tous les Cubes et ouvrez leurs boîtiers.'}},'fr'));
});

test('common application labels and short errors have actual translations in every non-English locale',async()=>{
 const messages=['Unknown','Copy to selected days','Identity conflict','Weekly schedule','Home Assistant registry response timed out','Radio request failed: {status}','What does this do?'];
 for(const language of Object.keys(LANGUAGES).filter(language=>!language.startsWith('en'))){
  const catalog=JSON.parse(await readFile(new URL(`../frontend/max-locale-${language}.json`,import.meta.url),'utf8'));
  for(const message of messages){
   const value=catalog[message];
   assert.ok(typeof value==='string'&&value.trim(),`${language}: ${message} is present`);
   assert.notEqual(value.trim().toLowerCase(),message.toLowerCase(),`${language}: ${message} must not fall back to copied English`);
  }
 }
 for(const [language,message]of [['bg','Valve'],['cy','None'],['ga','None'],['ga','Stop'],['ro','Finish'],['sv','Manual'],['te','LOW']]){
  const catalog=JSON.parse(await readFile(new URL(`../frontend/max-locale-${language}.json`,import.meta.url),'utf8'));
  assert.notEqual(catalog[message],message,`${language}: reviewed label ${message} must keep its native translation`);
 }
});
