// Shared UI translation bindings. This module also runs on the standalone English flasher.
const english=(message,values={})=>String(message).replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(values,key)?String(values[key]):match);
// Nested wizard and helper roots may share nodes; the latest explicit binding owns them.
const owners=new WeakMap();
export function createUiLocalizer(root,initial){
  let localizer,unsubscribe;
  const bindings=new Map();
  const ui={
    t:(message,values)=>localizer?.t?localizer.t(message,values):english(message,values),
    text(node,render){owners.set(node,ui);bindings.set(node,render);node.textContent=render();},
    refresh(){
      const host=root.host||root;
      if(host.isConnected!==false){host.setAttribute?.('lang',localizer?.language||'en');host.setAttribute?.('dir',localizer?.direction||'ltr');}
      const manualLanguage=String(localizer?.language||'en').replaceAll('_','-').split('-')[0].toLowerCase();
      const manual=['fr','es','it','de'].includes(manualLanguage)?`docs/manual/${manualLanguage}.html`:'';
      for(const node of root.querySelectorAll('a[data-manual-section]'))node.href='https://fensoft.github.io/ha-max-cube/'+manual+'#'+encodeURIComponent(node.getAttribute('data-manual-section'));
      for(const node of root.querySelectorAll('[data-i18n]')){
        if(!owners.has(node))node.textContent=ui.t(node.getAttribute('data-i18n'));
      }
      for(const node of root.querySelectorAll('[data-i18n-aria-label]'))node.setAttribute('aria-label',ui.t(node.getAttribute('data-i18n-aria-label')));
      if(root.matches?.('[data-i18n-aria-label]'))root.setAttribute('aria-label',ui.t(root.getAttribute('data-i18n-aria-label')));
      for(const [node,render] of bindings){if(owners.get(node)!==ui){bindings.delete(node);continue;}if(root.contains&&!root.contains(node)){owners.delete(node);bindings.delete(node);continue;}node.textContent=render();}
    },
    setLocalizer(next){unsubscribe?.();localizer=next;unsubscribe=localizer?.subscribe(()=>ui.refresh());ui.refresh();},
    dispose(){unsubscribe?.();unsubscribe=null;for(const node of bindings.keys())if(owners.get(node)===ui)owners.delete(node);bindings.clear();}
  };
  ui.setLocalizer(initial);return ui;
}

export function localizedError(messageId,messageValues={}){
  const error=new Error(english(messageId,messageValues));error.messageId=messageId;error.messageValues=messageValues;return error;
}
export function translateError(error,t=english){return error?.messageId?t(error.messageId,error.messageValues):error?.message||String(error);}
