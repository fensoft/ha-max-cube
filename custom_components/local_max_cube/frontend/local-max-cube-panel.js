import {Localizer} from './max-localize.js?v=f6041bb343e8';
/* Native HA sidebar entry. No Lovelace resource or user configuration. */
import {MaxCubeCard} from './max-cube-card.js?v=f6041bb343e8';
// The device drawer owns all entity controls; Cube contains setup and maintenance tools only.
class NativeMaxCubeContent extends MaxCubeCard {}
// Own the content tag so an older dashboard resource cannot select its old class.
if(!customElements.get('local-max-cube-content-vf6041bb343e8'))customElements.define('local-max-cube-content-vf6041bb343e8',NativeMaxCubeContent);
const VIEWS=[['rooms','Rooms'],['devices','Devices'],['heating','Heating'],['thermal','Thermal'],['backups','Backups'],['cube','Cube'],['diagnostics','Diagnostics']];

export class LocalMaxCubePanel extends HTMLElement {
  constructor(){
    super();this.attachShadow({mode:'open'});this._view='rooms';this._localizer=new Localizer();
    this.shadowRoot.innerHTML=`<style>
      :host{display:block;height:100%;overflow:auto;background:var(--primary-background-color);color:var(--primary-text-color);font-family:var(--paper-font-body1_-_font-family,system-ui)}
      header{position:sticky;top:0;z-index:2;background:var(--app-header-background-color,var(--primary-background-color));color:var(--app-header-text-color,var(--primary-text-color));border-bottom:1px solid var(--divider-color)}
      .title{display:flex;align-items:center;gap:12px;padding:8px 20px;min-height:56px;font-size:20px;font-weight:600}
      button{border:0;background:transparent;color:inherit;cursor:pointer;width:40px;height:40px;border-radius:50%;font:inherit}
      button:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
      nav{display:flex;overflow-x:auto;padding:0 20px;gap:8px}a{flex-shrink:0;padding:14px 16px;text-decoration:none;color:inherit;border-bottom:3px solid transparent;white-space:nowrap;font-size:14px}
      a[aria-current=page]{border-color:var(--primary-color);color:var(--primary-color);font-weight:600}
      main{max-width:1440px;margin:auto;padding:24px}local-max-cube-content-vf6041bb343e8{display:block}
      :host([narrow]) main{padding:12px}:host([narrow]) nav{padding:0 8px;gap:0}:host([narrow]) a{padding:12px}
      @media(max-width:600px){main{padding:10px}nav{padding:0 6px;gap:0}a{padding:12px}.title{padding:8px}}
    </style><header><div class="title"><button data-menu aria-label="Toggle sidebar"><ha-icon icon="mdi:menu"></ha-icon></button><span>MAX! Cube</span></div><nav aria-label="MAX! Cube sections">${VIEWS.map(([key,label])=>`<a href="/local-max-cube/${key}" data-view="${key}">${label}</a>`).join('')}</nav></header><main></main>`;
    this._card=document.createElement('local-max-cube-content-vf6041bb343e8');this._card.localizer=this.localizer;this._card.setConfig({view:this._view});
    this.shadowRoot.querySelector('main').append(this._card);
    this.shadowRoot.querySelector('[data-menu]').onclick=()=>this.dispatchEvent(new CustomEvent('hass-toggle-menu',{bubbles:true,composed:true}));
    for(const link of this.shadowRoot.querySelectorAll('[data-view]'))link.onclick=event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button)return;
      event.preventDefault();this._select(link.dataset.view);
      history.pushState(null,'',link.getAttribute('href'));
      window.dispatchEvent(new CustomEvent('location-changed',{detail:{replace:false}}));
    };
    this._highlight();this._subscribeLocale();
  }
  get localizer(){return this._localizer;}
  set localizer(value){if(value===this._localizer)return;this._unsubscribe?.();this._localizer=value||new Localizer();if(this._card)this._card.localizer=this.localizer;this._subscribeLocale();}
  _subscribeLocale(){this._unsubscribe?.();this._unsubscribe=this.localizer.subscribe(()=>this._refreshLocale());this._refreshLocale();}
  _refreshLocale(){
    // The persistent navigation/card DOM preserves child editors and confirmations.
    if(this.isConnected){this.lang=this.localizer.language;this.dir=this.localizer.direction;}
    for(const [key,label] of VIEWS)this.shadowRoot.querySelector(`[data-view="${key}"]`).textContent=this.localizer.t(label);
    this.shadowRoot.querySelector('[data-menu]').setAttribute('aria-label',this.localizer.t('Toggle sidebar'));
    this.shadowRoot.querySelector('nav').setAttribute('aria-label',this.localizer.t('MAX! Cube sections'));
  }
  connectedCallback(){this._subscribeLocale();}
  disconnectedCallback(){this._unsubscribe?.();}
  set hass(value){this._hass=value;this.localizer.setLanguage(value.locale?.language||value.language||'en');this._card.hass=value;}
  set narrow(value){this.toggleAttribute('narrow',Boolean(value));}
  set route(value){
    const view=(value?.path||'').split('/').filter(Boolean).at(-1);
    const canonical=({overview:'diagnostics',maintenance:'cube'})[view]||view;
    this._select(VIEWS.some(([key])=>key===canonical)?canonical:'rooms');
    if(canonical!==view&&location.pathname==='/local-max-cube/'+view){
      history.replaceState(null,'','/local-max-cube/'+canonical+location.search+location.hash);
      window.dispatchEvent(new CustomEvent('location-changed',{detail:{replace:true}}));
    }
  }
  _select(view){
    if(view!==this._view){
      this._scrollPositions??=new Map();this._scrollPositions.set(this._view,this.scrollTop);
      this._view=view;this._card.setConfig({view});
      requestAnimationFrame(()=>{if(this._view===view)this.scrollTop=this._scrollPositions.get(view)||0;});
    }
    this._highlight();
    const active=this.shadowRoot.querySelector('[aria-current=page]'),nav=this.shadowRoot.querySelector('nav');
    if(active){const a=active.getBoundingClientRect(),n=nav.getBoundingClientRect();if(a.left<n.left||a.right>n.right)nav.scrollLeft+=a.left<n.left?a.left-n.left:a.right-n.right;}
  }
  _highlight(){for(const link of this.shadowRoot.querySelectorAll('[data-view]')){
    if(link.dataset.view===this._view)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }}
}
if(!customElements.get('local-max-cube-panel-vf6041bb343e8'))customElements.define('local-max-cube-panel-vf6041bb343e8',LocalMaxCubePanel);

export const MESSAGES = [
  "Rooms",
  "Devices",
  "Heating",
  "Thermal",
  "Backups",
  "Cube",
  "Diagnostics",
  "Toggle sidebar",
  "MAX! Cube sections"
];
