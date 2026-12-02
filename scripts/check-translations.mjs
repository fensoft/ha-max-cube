/* Offline source inventory and catalog validation. No translation service calls. */
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {LANGUAGES} from '../frontend/max-languages.js';
import {validateCatalog} from '../frontend/max-localize.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');

const jsString=/(?:"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*')/g;
function decodeEntities(value){
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(_,entity)=>{
    if(entity[0]==='#')return String.fromCodePoint(entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):Number(entity.slice(1)));
    return {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:'\u00a0'}[entity.toLowerCase()];
  });
}
export function extractMarkupMessages(source){
  const messages=new Set(),fragments=[source];
  for(const match of source.matchAll(jsString)){
    try{fragments.push(vm.runInNewContext(match[0],Object.create(null),{timeout:100}));}catch{/* A raw template fragment may resemble a JS string. */}
  }
  for(const fragment of fragments)for(const match of fragment.matchAll(/\bdata-i18n(?:-aria-label)?\s*=\s*(["'])(.*?)\1/gs))messages.add(decodeEntities(match[2]));
  return messages;
}

// Short labels (Radio, USB, firmware identifiers) can legitimately be shared.
// Complete guidance must be translated; a large catalog cannot pass by changing
// a handful of labels while leaving the instructions in English.
export function validateTranslatedContent(source,catalog,language){
  if(/^en(?:-|$)/i.test(language))return;
  const entries=Object.entries(source);
  const forms=value=>typeof value==='string'?[value]:value&&typeof value==='object'?Object.values(value).filter(value=>typeof value==='string'):[];
  const normalize=value=>value.normalize('NFC').trim().replace(/\s+/gu,' ').toLowerCase();
  const matched=entries.map(([key,value])=>{
    const english=new Set(forms(value).map(normalize)),translated=forms(catalog[key]);
    return {key,translated,copied:translated.filter(value=>english.has(normalize(value)))};
  });
  const unchanged=matched.filter(({translated,copied})=>translated.length&&translated.length===copied.length);
  const prose=matched.filter(({copied})=>copied.some(value=>{const text=normalize(value),words=(text.match(/\p{L}+/gu)||[]).length;return words>=10||words>=6&&/[.!?…]$/.test(text);}));
  if(prose.length)throw Error(`Untranslated English prose in ${language}: ${prose.map(({key})=>key).join('\n')}`);
  if(entries.length>20&&unchanged.length/entries.length>0.5)throw Error(`Catalog ${language} contains no substantial translated content (more than half is unchanged English)`);
}

export async function collectMessages(){
  const messages=new Set();
  const previous={HTMLElement:globalThis.HTMLElement,customElements:globalThis.customElements};
  // Inventories may derive labels from field tables in custom-element modules.
  // Import them without constructing UI or connecting to Home Assistant.
  globalThis.HTMLElement??=class {};
  const elements=new Map();globalThis.customElements??={get:name=>elements.get(name),define:(name,value)=>elements.set(name,value)};
  try{
    for(const folder of ['frontend','web-flasher'])for(const name of (await readdir(join(root,folder))).filter(name=>name.endsWith('.js')&&!['max-languages.js','max-localize.js','localize-ui.js'].includes(name))){
      const path=join(root,folder,name),source=await readFile(path,'utf8');
      for(const message of extractMarkupMessages(source))messages.add(message);
      // Only a quoted literal may follow the opening parenthesis. The regexp
      // consumes the entire JS string, so vm sees a string expression only.
      const literal=/\b(?:t|html|english|localizedError)\s*\(\s*((?:"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'))/g;
      for(const match of source.matchAll(literal))messages.add(vm.runInNewContext(match[1],Object.create(null),{timeout:100}));
      if(/export\s+const\s+MESSAGES\b/.test(source)){
        const module=await import(pathToFileURL(path));
        for(const message of module.MESSAGES)messages.add(message);
      }
    }
  }finally{
    for(const key of Object.keys(previous))if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key];
  }
  for(const message of messages)if(typeof message!=='string'||!message.trim()||message.includes('<style'))throw Error('Invalid source message inventory');
  return Object.fromEntries([...messages].sort().map(message=>[message,message]));
}

function flatten(value,prefix='',result={}){
  if(typeof value==='string')result[prefix]=value;
  else if(value&&typeof value==='object')for(const [key,child] of Object.entries(value))flatten(child,prefix?prefix+'.'+key:key,result);
  return result;
}

export async function checkTranslations(){
  const source=await collectMessages();
  const canonical=JSON.parse(await readFile(join(root,'frontend/max-locale-en.json'),'utf8'));
  validateCatalog(source,canonical);
  const setup=flatten(JSON.parse(await readFile(join(root,'custom_components/local_max_cube/strings.json'),'utf8')));
  let count=0;
  for(const language of Object.keys(LANGUAGES)){
    const catalog=JSON.parse(await readFile(join(root,`frontend/max-locale-${language}.json`),'utf8'));
    validateCatalog(source,catalog);
    validateTranslatedContent(source,catalog,language);
    const translatedSetup=flatten(JSON.parse(await readFile(join(root,`custom_components/local_max_cube/translations/${language}.json`),'utf8')));
    validateCatalog(setup,translatedSetup);
    validateTranslatedContent(setup,translatedSetup,language);
    count++;
  }
  return {languages:count,messages:Object.keys(source).length};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(process.argv.includes('--extract')){
    const messages=await collectMessages();
    await writeFile(join(root,'frontend/max-locale-en.json'),JSON.stringify(messages,null,2)+'\n');
    console.log(`Extracted ${Object.keys(messages).length} English messages`);
  }else console.log(await checkTranslations());
}
