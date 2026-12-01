import {FirmwareWizard} from './max-firmware-wizard.js?v=ed89381566c3';
import {loadGithubRelease,loadSignedRecovery} from './release.js?v=ed89381566c3';

const style=`
:host{display:block;margin:0;height:100%;color:var(--primary-text-color,#e5edf5);font:inherit}
*{box-sizing:border-box}[hidden]{display:none!important}
.panel{height:100%;border:1px solid color-mix(in srgb,var(--primary-color,#40a9c9) 35%,var(--divider-color,#344251));border-radius:16px;padding:22px;background:linear-gradient(135deg,color-mix(in srgb,var(--primary-color,#40a9c9) 8%,var(--card-background-color,#17212d)),var(--card-background-color,#17212d))}
.launcher-head{display:flex;align-items:center;gap:13px;margin-bottom:14px}.launcher-icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:42px;height:42px;border-radius:12px;color:var(--primary-color,#40a9c9);background:color-mix(in srgb,var(--primary-color,#40a9c9) 14%,transparent)}.launcher-icon svg{width:24px;height:24px}.launcher-head h2{margin:0;font-size:17px}.launcher-head .eyebrow{font-size:10px;font-weight:700;letter-spacing:.1em;color:var(--secondary-text-color,#9aaabc);margin-bottom:6px}.launcher-footer{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:20px}.launcher-footer .actions{margin:0}.channels{font-size:11px;color:var(--secondary-text-color,#9aaabc)}button[data-install]{display:inline-flex;align-items:center;justify-content:center;gap:14px;min-height:44px;background:color-mix(in srgb,var(--primary-color,#1686a5) 60%,#000);color:#fff;border-color:transparent;font-weight:600}button[data-install] svg{width:17px;height:17px}button[data-install]:hover{filter:brightness(1.08)}
h2{font-size:18px;margin:0 0 8px}h3{font-size:15px;margin:8px 0 12px}p,li{font-size:13px;line-height:1.6}p{margin:10px 0}ol{padding-left:22px}
.hint,.step{color:var(--secondary-text-color,#9aaabc)}.step{font-size:10px;font-weight:700;letter-spacing:.1em}
.tabs,.actions{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.tabs{border-bottom:1px solid var(--divider-color,#344251);padding-bottom:12px}
button,input,select{font:inherit;color:inherit}button,select,input:not([type=checkbox]){border:1px solid var(--divider-color,#344251);background:var(--card-background-color,#17212d);border-radius:9px;padding:10px 12px;max-width:100%}
button{cursor:pointer;font-size:13px}button[aria-selected=true]{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}button:disabled{opacity:.45;cursor:not-allowed}
button:focus-visible,input:focus-visible,select:focus-visible,summary:focus-visible{outline:2px solid var(--primary-color,#40a9c9);outline-offset:3px}
input:not([type=checkbox]),select{display:block;width:100%;margin:8px 0 12px}label{font-size:13px;display:block;margin:8px 0}label span{display:block}label span:not(:first-child){font-size:12px}
input[type=checkbox]{width:20px;height:20px;flex-shrink:0;accent-color:var(--primary-color,#1686a5)}.check{display:flex;gap:10px;align-items:flex-start;margin:14px 0}
.layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.card{padding:16px;border:1px solid var(--divider-color,#344251);border-radius:12px;background:var(--secondary-background-color,#1a2734);margin:12px 0;min-width:0}.layout>.card{margin:0}
.notice,.warning{padding:12px;border-left:3px solid var(--warning-color,#eeae57);background:color-mix(in srgb,var(--warning-color,#eeae57) 9%,transparent);border-radius:8px}.error{color:var(--error-color,#ee7777)}
pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:200px;overflow:auto;font-size:12px}progress{width:100%;accent-color:var(--primary-color,#1686a5)}a{color:var(--primary-color,#40a9c9)}summary{cursor:pointer;font-size:13px;font-weight:600}details{margin:12px 0}.session-heading{display:flex;justify-content:space-between;align-items:center;gap:8px}
@media(max-width:700px){.layout{grid-template-columns:1fr}.panel{padding:12px}}
`;

export class MaxCubeFirmware extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});}
  update(hass,model){
    this.hass=hass;this.model=model;
    const mac=String(model.info?.mac_address||'').toUpperCase();
    const identity=(model.cubeId||'onboarding')+'|'+mac;
    const authorized=hass.user?.is_admin===true;
    if(this.wizard&&authorized){
      if(!this.wizard.initialMac||!mac||mac===this.wizard.initialMac){this.authorized=true;this.wizard.update(model);return;}
    }
    if(this.identity!==identity||!authorized){this.stop();this.identity=identity;}
    this.authorized=authorized;this.mac=mac;
    if(authorized&&!this.shadowRoot.querySelector('[data-install]'))this.render();
    if(authorized)this.updateRecovery();
  }
  get wizardOpen(){return !!this.wizard?.dialog.open||!!this.downloading;}
  networkOptions(){return {networkSetup:request=>this.hass.callWS({type:'local_max_cube/mqtt_setup',...request}),networkHost:this.model?.info?.ip_address||'',networkPort:Number(this.model?.info?.tcp_port)||2323,expectedMac:this.mac||''};}
  stop(){this.authorized=false;this.wizard?.dispose();this.wizard=null;this.shadowRoot.replaceChildren();}
  disconnectedCallback(){queueMicrotask(()=>{if(!this.isConnected)this.stop();});}
  updateEntity(){return Object.entries(this.hass?.states||{}).find(([id,state])=>id.startsWith('update.')&&String(state.attributes?.mac_address||'').toUpperCase()===this.mac);}
  updateRecovery(){
    const section=this.shadowRoot.querySelector('[data-recovery-updates]');if(!section)return;
    section.hidden=!this.mac;
    const found=this.updateEntity(),state=found?.[1];
    const button=section.querySelector('[data-native-update]');
    button.disabled=!found||this.checkingUpdate;button.textContent=this.checkingUpdate?'Checking firmware updates?':state?.attributes?.in_progress?'View update progress':state?.state==='on'?'Install update in Home Assistant':'Check firmware updates';
    section.querySelector('[data-update-version]').textContent=state?'Installed: '+(state.attributes.installed_version||'Unknown')+' · Latest: '+(state.attributes.latest_version||'Checking…'):'Home Assistant checks releases automatically every six hours. Available firmware appears in Settings → System → Updates.';
    section.querySelector('[data-download-uf2]').disabled=this.downloading||!['enabled','disabled'].includes(this.model?.info?.radio_credit_checks);
  }
  renderRecovery(){
    const section=document.createElement('section');section.className='card';section.dataset.recoveryUpdates='';
    section.innerHTML=`<h3>Recovery v4 firmware updates</h3><p data-update-version role="status"></p><p>Home Assistant notifies you when a new release is available. Click Install in the update dialog to download, authenticate and install it automatically over Ethernet. The original credit / no credit mode, settings and pairings are preserved.</p><div class="actions"><button data-native-update>Check firmware updates</button><button data-download-uf2>Download signed UF2 for USB</button></div><p data-recovery-status role="status" class="hint"></p><details><summary>USB updates and migration</summary><p>For a Cube already migrated to Recovery v4, download its signed UF2, hold the underside button while reconnecting USB power, then release it when the recovery drive appears. Copy the UF2 to that drive and keep power connected. The Cube authenticates, installs and restarts automatically. Verify the reported firmware afterward.</p><p>Older bootloaders require a one-time migration before these updates work. Do not copy a raw application or a v4 package to an older loader. Cube x4 recovery is not supported.</p><a href="https://github.com/fensoft/a-culfw/blob/v12.0.1/culfw/Devices/CUBe/RECOVERY.md#normal-remote-and-usb-updates-after-migration" target="_blank" rel="noopener">Recovery v4 update and migration instructions</a></details>`;
    this.shadowRoot.querySelector('.panel').append(section);
    section.querySelector('[data-native-update]').onclick=async()=>{
      const found=this.updateEntity();if(!this.authorized||!this.isConnected||!found||this.checkingUpdate)return;
      const entityId=found[0],mac=this.mac;
      const current=()=>this.authorized&&this.isConnected&&this.mac===mac&&this.updateEntity()?.[0]===entityId;
      if(found[1].state!=='on'&&!found[1].attributes?.in_progress){
        const status=section.querySelector('[data-recovery-status]');
        this.checkingUpdate=true;status.textContent='Checking the latest official firmware release?';this.updateRecovery();
        try{
          await this.hass.callService('homeassistant','update_entity',{entity_id:entityId});
          if(current())status.textContent='Firmware check finished. See the update dialog for the reported release.';
        }catch{
          if(current())status.textContent='Could not refresh firmware updates. Check Home Assistant connectivity and retry.';
          return;
        }finally{this.checkingUpdate=false;this.updateRecovery();}
      }
      if(current())this.dispatchEvent(new CustomEvent('hass-more-info',{detail:{entityId},bubbles:true,composed:true}));
    };
    section.querySelector('[data-download-uf2]').onclick=async()=>{
      if(!this.authorized||this.downloading||!this.isConnected)return;
      const mode=this.model?.info?.radio_credit_checks,mac=this.mac;
      this.downloading=true;this.updateRecovery();
      const status=section.querySelector('[data-recovery-status]');status.textContent='Downloading and authenticating the signed release…';
      try{
        const release=await loadSignedRecovery(this.hass,mode);
        if(!this.authorized||!this.isConnected||this.mac!==mac||this.model?.info?.radio_credit_checks!==mode)return;
        const url=URL.createObjectURL(new Blob([release.bytes],{type:'application/octet-stream'}));
        const link=document.createElement('a');link.href=url;link.download=release.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
        status.textContent='Signed '+release.tag+' download requested: '+release.name+'. Copy it only to a Recovery v4 drive, then verify the restarted Cube.';
      }catch(error){status.textContent=error.message||'Signed firmware is unavailable. Check HA internet access and retry.';}
      finally{this.downloading=false;this.updateRecovery();}
    };
  }
  render(){
    this.shadowRoot.innerHTML=`<style>${style}</style><section class="panel" lang="en" aria-label="USB firmware assistant"><div class="launcher-head"><span class="launcher-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 1v4m6-4v4M9 19v4m6-4v4M1 9h4m-4 6h4m14-6h4m-4 6h4M9 12h6m-3-3v6"/></svg></span><div><div class="eyebrow">SETUP &amp; RECOVERY</div><h2>Firmware &amp; MQTT setup</h2></div></div><p class="hint">Install, update or recover your Cube firmware, and configure its MQTT connection in one guided flow.</p><div class="launcher-footer"><div class="actions"><button data-install>Install firmware<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></button></div><span class="channels">GitHub releases · USB / Ethernet</span></div></section>`;
    this.renderRecovery();
    this.shadowRoot.querySelector('[data-install]').onclick=()=>{
      if(!this.authorized||!this.isConnected||this.wizard)return;
      this.wizard=new FirmwareWizard(this.shadowRoot,{model:this.model,expectedMac:this.mac,networkOptions:this.networkOptions(),releaseLoader:(app,options)=>loadGithubRelease(this.hass,app,options),allowed:()=>this.authorized&&this.isConnected,onClose:()=>{
        this.wizard=null;this.identity=undefined;this.update(this.hass,this.model);this.shadowRoot.querySelector('[data-install]')?.focus();
      }});
    };
  }
}
if(!customElements.get('max-cube-firmware-ved89381566c3'))customElements.define('max-cube-firmware-ved89381566c3',MaxCubeFirmware);
