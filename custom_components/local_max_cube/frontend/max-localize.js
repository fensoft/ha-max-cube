/* Local, per-panel translations. Catalogs contain text, never executable code. */
import {LANGUAGES} from './max-languages.js?v=ebb2210ca524';

export const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const placeholders=value=>[...String(value).matchAll(/\{([A-Za-z]\w*)\}/g)].map(match=>match[1]).sort();
const interpolate=(message,values,format=String)=>String(message).replace(/\{([A-Za-z]\w*)\}/g,(match,key)=>Object.hasOwn(values,key)?format(values[key]):match);
export const english=(message,values={})=>interpolate(message,values);
const EMPTY_CATALOG=Object.freeze({});
const PLURAL_FORMS=new Set(['zero','one','two','few','many','other']);
const validCatalog=catalog=>!!catalog&&typeof catalog==='object'&&!Array.isArray(catalog);
const escapedNewline=text=>/\\[nr]/.test(text);
const validText=(text,message)=>typeof text==='string'&&!!text.trim()&&!escapedNewline(text)&&JSON.stringify(placeholders(text))===JSON.stringify(placeholders(message));

export function resolveLanguage(value){
  if(typeof value!=='string')return 'en';
  const normalized=value.replaceAll('_','-').toLowerCase();
  return Object.keys(LANGUAGES).find(code=>code.toLowerCase()===normalized)
    ||Object.keys(LANGUAGES).find(code=>code.toLowerCase()===normalized.split('-')[0])||'en';
}

export function validateCatalog(source,catalog,{partial=false}={}){
  if(!catalog||typeof catalog!=='object'||Array.isArray(catalog))throw Error('Catalog must be an object');
  const errors=[];
  for(const key of Object.keys(catalog))if(!Object.hasOwn(source,key))errors.push(`Extra message: ${key}`);
  for(const [key,original] of Object.entries(source)){
    if(!Object.hasOwn(catalog,key)){if(!partial)errors.push(`Missing message: ${key}`);continue;}
    const value=catalog[key],forms=typeof value==='string'?[value]:value&&typeof value==='object'&&!Array.isArray(value)?Object.values(value):[];
    if(!forms.length||forms.some(form=>typeof form!=='string'||!form.trim())){errors.push(`Invalid message string: ${key}`);continue;}
    if(forms.some(escapedNewline))errors.push(`Escaped newline in message: ${key}`);
    if(typeof value==='object'&&(!Object.hasOwn(value,'other')||Object.keys(value).some(form=>!['zero','one','two','few','many','other'].includes(form))))errors.push(`Invalid plural message: ${key}`);
    const reference=typeof original==='string'?original:original.other;
    for(const form of forms)if(JSON.stringify(placeholders(form))!==JSON.stringify(placeholders(reference)))errors.push(`Placeholder mismatch: ${key}`);
  }
  if(errors.length)throw Error(errors.join('\n'));
  return true;
}

const catalogs=new Map();
const LOAD_RETRY_MS=30000;
async function loadDefault(language){
  if(language==='en')return EMPTY_CATALOG;
  const cached=catalogs.get(language);
  if(cached&&(!cached.retryAfter||Date.now()<cached.retryAfter))return cached.pending;
  const url=new URL(`./max-locale-${language}.json`,import.meta.url);
  url.search=new URL(import.meta.url).search;
  const entry={retryAfter:0};
  const pending=fetch(url).then(response=>{if(!response.ok)throw Error('Translation catalog unavailable');return response.json();}).then(catalog=>{
    if(!validCatalog(catalog))throw Error('Invalid translation catalog');
    return Object.freeze(catalog);
  }).catch(error=>{entry.retryAfter=Date.now()+LOAD_RETRY_MS;throw error;});
  entry.pending=pending;catalogs.set(language,entry);return pending;
}

export class Localizer {
  constructor({language='en',loadCatalog=loadDefault}={}){
    this.language='en';this.direction='ltr';this.catalog=EMPTY_CATALOG;this._loadCatalog=loadCatalog;this._listeners=new Set();this._generation=0;
    this.t=this.t.bind(this);this.html=this.html.bind(this);
    if(resolveLanguage(language)!=='en')this.setLanguage(language);
  }
  t(message,values={}){
    let translated=Object.hasOwn(this.catalog,message)?this.catalog[message]:message;
    if(translated&&typeof translated==='object'){
      const forms=Object.entries(translated);
      if(Array.isArray(translated)||!Object.hasOwn(translated,'other')||forms.some(([form,text])=>!PLURAL_FORMS.has(form)||!validText(text,message)))translated=message;
      else{
        // Counts stay numeric until plural selection; interpolation formats them afterwards.
        const category=typeof values.count==='number'&&Number.isFinite(values.count)?new Intl.PluralRules(this.language).select(values.count):'other';
        translated=translated[category]??translated.other;
      }
    }
    if(!validText(translated,message))translated=message;
    let formatter;
    return interpolate(translated,values,value=>typeof value==='number'&&Number.isFinite(value)?(formatter??=new Intl.NumberFormat(this.language,{maximumFractionDigits:20})).format(value):String(value));
  }
  html(message,values={}){return escapeHtml(this.t(message,values));}
  subscribe(callback){this._listeners.add(callback);return ()=>this._listeners.delete(callback);}
  setLanguage(value){
    const language=resolveLanguage(value);
    if(this._requested===language&&(!this._failed||Date.now()<this._retryAfter))return this._pending||Promise.resolve();
    this._requested=language;this._failed=false;const generation=++this._generation;
    let result;
    try{result=language==='en'?EMPTY_CATALOG:this._loadCatalog(language);}catch(error){result=Promise.reject(error);}
    this._pending=Promise.resolve(result).then(catalog=>({catalog,failed:!validCatalog(catalog)}),()=>({catalog:EMPTY_CATALOG,failed:true})).then(({catalog,failed})=>{
      if(generation!==this._generation)return;
      this._failed=failed;this._retryAfter=failed&&this._loadCatalog===loadDefault?Date.now()+LOAD_RETRY_MS:0;
      const effective=failed?EMPTY_CATALOG:catalog,changed=this.language!==language||this.catalog!==effective;
      this.language=language;this.direction=LANGUAGES[language]?.isRTL?'rtl':'ltr';
      this.catalog=effective;
      if(changed)for(const listener of [...this._listeners])listener(this);
    });
    return this._pending;
  }
}
