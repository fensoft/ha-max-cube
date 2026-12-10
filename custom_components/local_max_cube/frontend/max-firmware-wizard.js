import {createUiLocalizer,localizedError,translateError} from './localize-ui.js?v=ebb2210ca524';
import {mountRecovery} from './app.js?v=ebb2210ca524';
import {mountEthernetMqtt} from './max-mqtt-setup.js?v=ebb2210ca524';
import {recoveryTemplate,mqttTemplate} from './firmware-templates.js?v=ebb2210ca524';
import {configurationBackupGuide} from './backup-guide.js?v=ebb2210ca524';

const MAC=/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const LABELS=['Prepare','Flash','MQTT','Verify'];
const UPDATE_LABELS=['Prepare','Review','Update'];
// Route-specific step names are selected dynamically by updateNavigation.
export const MESSAGES=[...LABELS,...UPDATE_LABELS];
const STYLE=`dialog{box-sizing:border-box;width:min(1040px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;border:1px solid var(--divider-color,#344251);border-radius:18px;padding:24px;color:var(--primary-text-color,#e5edf5);background:var(--card-background-color,#17212d)}dialog::backdrop{background:#0009}.wizard-head,.wizard-nav{display:flex;align-items:center;justify-content:space-between;gap:12px}.wizard-progress{display:flex;gap:8px;list-style:none;padding:0;flex-wrap:wrap}.wizard-progress li{padding:8px 12px;border-radius:20px;font-size:12px;background:var(--secondary-background-color,#1a2734);color:var(--secondary-text-color,#9aaabc)}.wizard-progress [aria-current=step]{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}.wizard-nav{border-top:1px solid var(--divider-color,#344251);padding-top:16px;margin-top:20px}.wizard-route{display:flex;align-items:flex-start;gap:12px;padding:16px;border:1px solid var(--divider-color,#344251);border-radius:12px;margin:12px 0}.wizard-route input{width:20px;height:20px;flex-shrink:0}.wizard-route strong{display:block}.wizard-route small{display:block;margin-top:5px;line-height:1.5}.wizard-complete{color:var(--success-color,#52bd98)}@media(max-width:600px){dialog{padding:16px}.wizard-progress{gap:4px}.wizard-progress li{padding:7px}}`;

/** USB first install, automatic signed Ethernet updates, and Ethernet MQTT setup. */
export class FirmwareWizard {
  constructor(host,{localizer=null,model={},expectedMac='',allowed=()=>false,onClose=()=>{},releaseLoader=null,networkOptions={}}={}){
    this.model=model;this.initialMac=expectedMac;this.allowed=allowed;this.onClose=onClose;
    this.releaseLoader=releaseLoader;
    this.networkOptions=networkOptions;
    this.route=MAC.test(expectedMac)?'update':'install';this.step=0;this.flashVerified=false;this.mqttSaved=false;this.usbMac='';this.disposed=false;
    this.dialog=document.createElement('dialog');this.dialog.setAttribute('data-i18n-aria-label','Install firmware');
    this.dialog.innerHTML=`<style>${STYLE}</style><div class="wizard-head"><h2 data-i18n="Install firmware">Install firmware</h2><button data-wizard-close aria-label="Close installation wizard" data-i18n-aria-label="Close installation wizard" data-i18n="Close">Close</button></div><ol class="wizard-progress">${LABELS.map((label,index)=>`<li data-step-label="${index}">${index+1}. ${label}</li>`).join('')}</ol><div data-wizard-body></div><p data-wizard-message role="status" class="hint"></p><div class="wizard-nav"><button data-back data-i18n="Back">Back</button><button data-next data-i18n="Continue">Continue</button></div>`;
    this.dialog.querySelector('[data-wizard-close]').onclick=()=>this.close();
    this.dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
    this.dialog.querySelector('[data-back]').onclick=()=>this.go(this.step===2&&this.route==='mqtt'?0:this.step-1);
    this.dialog.querySelector('[data-next]').onclick=()=>{
      if(!this.canNext())return;
      if(this.step===3||(this.step===2&&this.route==='update')){this.close();return;}
      this.go(this.step===0&&this.route==='mqtt'?2:this.step+1);
    };
    this.localizer=localizer;this.ui=createUiLocalizer(this.dialog,localizer);host.append(this.dialog);this.renderStep();this.dialog.showModal();this.dialog.querySelector('[data-wizard-close]').focus();
  }
  setLocalizer(value){this.localizer=value;this.ui.setLocalizer(value);this.controller?.setLocalizer(value);this.updateNavigation();}
  get busy(){return !!this.updatingFirmware||!!this.controller?.busy;}
  get connected(){return !!this.controller?.connected;}
  liveMatch(){
    const mac=String(this.model.info?.mac_address||'').toUpperCase();
    const updated=Date.parse(this.model.anchor?.last_updated||'');
    return MAC.test(this.usbMac)&&this.model.connected===true&&mac===this.usbMac&&Number.isFinite(updated)&&Date.now()-updated<100000&&this.model.anchor?.last_updated!==this.reportAtProbe;
  }
  canNext(){
    if(this.disposed||!this.allowed()||this.busy||this.connected)return false;
    if(this.step===0)return this.route==='update'?!!this.networkOptions.updateFirmware:(this.route==='mqtt'?!!this.networkOptions.networkSetup:isSecureContext&&!!navigator.serial?.requestPort);
    if(this.step===1)return this.route==='update'?!!this.updateReview&&this.updateReview.available!==false:this.flashVerified;
    if(this.step===2)return this.route==='update'?!!this.updateResult:MAC.test(this.usbMac)&&(this.mqttSaved||this.liveMatch());
    return this.liveMatch();
  }
  update(model){this.model=model;this.updateNavigation();}
  updateNavigation(){
    const t=this.ui.t;
    if(this.disposed)return;
    const locked=this.busy||this.connected;
    const backupGuide=this.dialog.querySelector('[data-prepare-backup]');if(backupGuide)backupGuide.hidden=this.route!=='install';
    this.dialog.querySelector('[data-back]').disabled=this.step===0||locked;
    this.dialog.querySelector('[data-next]').disabled=!this.canNext();
    this.ui.text(this.dialog.querySelector('[data-next]'),()=>{
      if(this.route==='update'){
        if(this.step===0)return t('Review update');
        if(this.step===1)return this.updateReview&&this.updateReview.installedVersion===this.updateReview.targetVersion?t('Reinstall firmware'):t('Install update');
        if(this.updateResult)return t('Finish');
      }
      return this.step===3?t('Finish'):t('Continue');
    });
    this.dialog.querySelector('[data-wizard-close]').disabled=this.busy;
    this.ui.text(this.dialog.querySelector('[data-wizard-message]'),()=>{
      if(this.route==='update'&&this.step>0){
        if(this.updateError)return translateError(this.updateError,t);
        if(this.step===1)return this.updateReview?t('Review the versions and release notes. The Cube is unchanged until you choose Install update or Reinstall firmware.'):t('Checking the latest GitHub release and loading its release notes...');
        if(this.updateResult)return t('Firmware {version} installed and verified over Ethernet.',{version:this.updateResult.version});
        const state=this.networkOptions.firmwareState?.(),percent=state?.attributes?.update_percentage;
        return state?.attributes?.in_progress?t('Installing over Ethernet: {percent}%. Keep power and Ethernet connected.',{percent:Number.isFinite(percent)?percent:0}):t('Checking GitHub, detecting the installed credit mode and downloading the matching signed firmware. Keep power and Ethernet connected.');
      }
      if(this.step===1)return this.flashVerified?t('Application programmed and read-back verified. Disconnect and reconnect USB with J1 open before continuing.'):t('Continue is enabled only after both the bootloader and an application have been programmed and verified.');
      const transport=this.identityTransport||'USB';
      if(this.step===2){
        if(!this.usbMac)return t('Load or save MQTT settings to identify this Cube over USB serial or Ethernet. No settings are sent until you submit the form.');
        return this.mqttSaved?t('{transport} Cube identified: {mac}. Settings saved and read back. Continue to verify the broker connection.',{transport,mac:this.usbMac}):t('{transport} Cube identified: {mac}. Readback alone does not confirm the broker connection; save settings or wait for fresh matching discovery.',{transport,mac:this.usbMac});
      }
      if(this.step===3){
        const match=this.liveMatch();this.dialog.querySelector('[data-wizard-message]').classList.toggle('wizard-complete',match);
        return match?t('This same {transport} Cube is connected through MQTT. Reported firmware: {firmware}. {count} devices discovered.',{transport,firmware:this.model.info?.firmware||t('Unknown'),count:(this.model.devices||[]).length}):t('Waiting for a fresh MQTT report from Cube {mac}. Connect Ethernet and check the broker settings. Reports can take about 30 seconds; another Cube cannot complete this check.',{mac:this.usbMac||t('not yet identified')});
      }
      return '';
    });
    for(const label of this.dialog.querySelectorAll('[data-step-label]')){label.hidden=this.route==='update'&&Number(label.dataset.stepLabel)>2;this.ui.text(label,()=>t('{number}. {step}',{number:Number(label.dataset.stepLabel)+1,step:t(this.route==='update'?UPDATE_LABELS[Number(label.dataset.stepLabel)]||'Verify':LABELS[Number(label.dataset.stepLabel)])}));}
  }

  go(step){
    if(this.busy||this.connected||step<0||step>3)return;
    this.controller?.dispose();this.controller=null;this.step=step;this.renderStep();
  }
  renderStep(){
    const t=this.ui.t;
    if(this.step===1)this.flashVerified=false;
    const body=this.dialog.querySelector('[data-wizard-body]');
    this.ui.text(this.dialog.querySelector('[data-step-label="1"]'),()=>this.route==='update'?t("2. Update"):t("2. Flash"));
    for(const label of this.dialog.querySelectorAll('[data-step-label]')){
      if(Number(label.dataset.stepLabel)===this.step)label.setAttribute('aria-current','step');else label.removeAttribute('aria-current');
    }
    if(this.step===0){
      body.innerHTML=`<h3 data-i18n="Prepare your Cube and this PC">Prepare your Cube and this PC</h3><p data-i18n="Use desktop Chrome over HTTPS on the PC connected to the Cube with a USB data cable. Close KiTTY, SAM-BA and other programs using its serial port. No USB operation starts automatically.">Use desktop Chrome over HTTPS on the PC connected to the Cube with a USB data cable. Close KiTTY, SAM-BA and other programs using its serial port. No USB operation starts automatically.</p><p data-browser-status class="notice"></p><label class="wizard-route"><input type="radio" name="install-route" value="install" ${this.route==='install'?'checked':''}><span><strong data-i18n="Install or recover firmware">Install or recover firmware</strong><small data-i18n="For a Cube with the original firmware, or one in ROM recovery. You will open its case, use J1 to erase/unlock the chip, and explicitly flash a bootloader and application. Original firmware erasure is permanent.">For a Cube with the original firmware, or one in ROM recovery. You will open its case, use J1 to erase/unlock the chip, and explicitly flash a bootloader and application. Original firmware erasure is permanent.</small></span></label><label class="wizard-route"><input type="radio" name="install-route" value="mqtt" ${this.route==='mqtt'?'checked':''}><span><strong data-i18n="MQTT setup only">MQTT setup only</strong><small data-i18n="Skip flashing and configure MQTT over USB. For an ordinary firmware update, close this wizard and use the existing Firmware update tab to preserve settings.">Skip flashing and configure MQTT over USB. For an ordinary firmware update, close this wizard and use the existing Firmware update tab to preserve settings.</small></span></label>`;
      const backup=document.createElement('div');backup.dataset.prepareBackup='';backup.innerHTML=configurationBackupGuide({initial:true});body.querySelector('p').after(backup);
      this.ui.text(body.querySelector('[data-browser-status]'),()=>{
        if(this.route==='update')return t('Updates run through Home Assistant over Ethernet. Normal / No credit mode is detected automatically. Keep the Cube powered and connected.');
        if(this.networkOptions.networkSetup)return isSecureContext&&!!navigator.serial?.requestPort?t('Web Serial is available. You will choose the USB port yourself at the relevant step. Ethernet MQTT setup is also available for an already-flashed Cube.'):t('Use desktop Chrome for USB flashing, or select already-installed firmware for Ethernet MQTT setup. Ethernet MQTT setup is also available for an already-flashed Cube.');
        return isSecureContext&&!!navigator.serial?.requestPort?t('Web Serial is available. You will choose the USB port yourself at the relevant step.'):t('Use desktop Chrome for USB flashing, or select already-installed firmware for Ethernet MQTT setup.');
      });
      for(const radio of body.querySelectorAll('[name=install-route]'))radio.onchange=()=>{this.route=radio.value;this.updateNavigation();};
      this.ui.text(body.querySelector('[value=mqtt]').parentElement.querySelector('small'),()=>t("Skip flashing and configure MQTT over Ethernet through Home Assistant. No USB connection is needed."));
      this.ui.text(body.querySelector('p'),()=>this.route==='update'?t('Review the installed and target versions and GitHub release notes before starting the automatic Ethernet update. No USB connection is needed.'):t("For USB flashing, use desktop Chrome over HTTPS on the PC connected to the Cube. MQTT setup uses Ethernet through Home Assistant from any browser. No configuration is sent automatically."));
      this.ui.text(body.querySelector('[value=mqtt]').parentElement.querySelector('strong'),()=>t("MQTT setup only"));
      const option=document.createElement('label');option.className='wizard-route';option.innerHTML=`<input type="radio" name="install-route" value="update" ${this.route==='update'?'checked':''}><span><strong data-i18n="Update installed firmware">Update installed firmware</strong><small data-i18n="Automatically detect Normal / No credit mode, download the matching signed GitHub firmware, install over Ethernet and verify the restarted Cube. Settings and pairings are preserved. No USB drive is needed.">Automatically detect Normal / No credit mode, download the matching signed GitHub firmware, install over Ethernet and verify the restarted Cube. Settings and pairings are preserved. No USB drive is needed.</small></span>`;
      body.querySelector('[value=mqtt]').parentElement.before(option);
      option.querySelector('input').onchange=()=>{this.route='update';this.updateNavigation();};
    }else if(this.step===1&&this.route==='update'){
      body.innerHTML='<h3 data-i18n="Review firmware update">Review firmware update</h3><p data-recovery-context class="notice" hidden></p><dl><dt data-i18n="Installed version">Installed version</dt><dd data-source-version></dd><dt data-i18n="Target GitHub version">Target GitHub version</dt><dd data-target-version></dd><dt data-i18n="Firmware mode">Firmware mode</dt><dd data-credit-mode></dd></dl><h3 data-i18n="Release notes">Release notes</h3><div data-release-notes style="overflow-wrap:anywhere;max-height:360px;overflow:auto"></div>';
      this.updateReview=null;this.updateError='';this.updatingFirmware=true;
      void this.loadUpdateReview();
    }else if(this.step===2&&this.route==='update'){
      body.innerHTML='<h3 data-i18n="Update installed firmware">Update installed firmware</h3><p data-i18n="The Cube is updated automatically over Ethernet. Its Normal / No credit mode, MQTT settings and pairings are preserved.">The Cube is updated automatically over Ethernet. Its Normal / No credit mode, MQTT settings and pairings are preserved.</p>';
      this.updateResult=null;this.updateError='';this.updatingFirmware=true;
      void this.runEthernetUpdate();
    }else if(this.step===1){
      body.innerHTML=(this.step===1?"<h3 data-i18n=\"Flash the bootloader and application\">Flash the bootloader and application</h3>":"<h3 data-i18n=\"Start the firmware and configure MQTT\">Start the firmware and configure MQTT</h3>")+`<div data-recovery ${this.step===2?'hidden':''}>${recoveryTemplate}</div><div data-mqtt ${this.step===1?'hidden':''}>${mqttTemplate}</div>`;
      this.controller=mountRecovery(body,{
        localizer:this.localizer,firmwareBase:'./',releaseOnly:true,...this.networkOptions,expectedMac:this.initialMac||this.usbMac||this.sessionMac||'',networkSetup:this.networkOptions.networkSetup?async request=>{const expected=this.initialMac||this.usbMac||this.sessionMac||request.expected_mac;const result=await this.networkOptions.networkSetup({...request,...(expected?{expected_mac:expected}:{})});if(expected&&result.mac!==expected)throw localizedError("Cube identity mismatch");return result;}:null,releaseLoader:this.releaseLoader,allowed:()=>!this.disposed&&this.allowed(),changed:()=>queueMicrotask(()=>this.updateNavigation()),
        onFlashStart:()=>{this.flashVerified=false;this.updateNavigation();},
        onImageChange:()=>{this.flashVerified=false;this.updateNavigation();},
        onFlashResult:({application})=>{if(!this.disposed){this.flashVerified=/^(?:cube(?:x4)?_bl|cube_nocredit)\.bin$/i.test(application||'');this.updateNavigation();}},
      });
      if(this.step===1)this.ui.text(body.querySelector('#release-status'),()=>t("Firmware is downloaded and verified automatically from the latest official GitHub release."));
    }else if(this.step===2){
      this.controller=mountEthernetMqtt(body,{
        ...this.networkOptions,localizer:this.localizer,expectedMac:this.initialMac||this.sessionMac||this.usbMac||'',allowed:()=>!this.disposed&&this.allowed(),changed:()=>queueMicrotask(()=>this.updateNavigation()),
        networkSetup:async request=>{
          const expected=this.initialMac||this.sessionMac||this.usbMac||request.expected_mac;
          const result=await this.networkOptions.networkSetup({...request,...(expected?{expected_mac:expected}:{})});
          if(expected&&result.mac!==expected)throw localizedError("Cube identity mismatch");return result;
        },
        onMqttResult:({action,result})=>{if(this.disposed)return;this.sessionMac=this.usbMac=result.mac;this.identityTransport='Ethernet';this.reportAtProbe=this.model.anchor?.last_updated;if(action==='save')this.mqttSaved=true;this.updateNavigation();}
      });
    }else{
      body.innerHTML="<h3 data-i18n=\"Verify this Cube in Home Assistant\">Verify this Cube in Home Assistant</h3><p data-i18n=\"Keep Ethernet connected, leave J1 open, and allow the firmware to connect to the local broker used by Home Assistant. This check compares the MQTT Cube MAC with the identity read through your selected connection and waits for a new report.\">Keep Ethernet connected, leave J1 open, and allow the firmware to connect to the local broker used by Home Assistant. This check compares the MQTT Cube MAC with the identity read through your selected connection and waits for a new report.</p><p data-i18n=\"Finish confirms discovery of the same running Cube. Check the reported firmware version before considering an update complete. Sleeping devices can appear after their next radio report.\">Finish confirms discovery of the same running Cube. Check the reported firmware version before considering an update complete. Sleeping devices can appear after their next radio report.</p>";
    }
    this.ui.refresh();this.updateNavigation();
  }
  async loadUpdateReview(){
    try{
      const review=await this.networkOptions.prepareFirmware();
      if(this.disposed)return;
      if(!this.allowed())throw localizedError('Administrator access is required');
      this.updateReview=review;
      if(review.available===false)this.updateError=review.error?Error(review.error):localizedError('Cube unavailable');
      const recoveryContext=this.dialog.querySelector('[data-recovery-context]');
      recoveryContext.hidden=!review.recoveryMode;
      if(review.recoveryMode)this.ui.text(recoveryContext,()=>this.ui.t('Ethernet recovery detected at {ip}; network MAC {mac} verified. The source version and Normal / No credit mode come from the last known Cube MQTT report. Installation will resume directly without B01 or USB.',{ip:review.ipAddress,mac:review.mac}));
      this.dialog.querySelector('[data-source-version]').textContent=review.installedVersion;
      this.dialog.querySelector('[data-target-version]').textContent=review.targetVersion;
      this.ui.text(this.dialog.querySelector('[data-credit-mode]'),()=>review.creditMode==='disabled'?this.ui.t('No credit'):this.ui.t('Normal'));
      await this.renderUpdateNotes(review.notes);
    }catch(error){if(!this.disposed)this.updateError=error?.messageId||error?.message?error:localizedError('Could not load the firmware release. Go back and retry.');}
    finally{this.updatingFirmware=false;if(!this.disposed)this.updateNavigation();}
  }
  async renderUpdateNotes(notes){
    const container=this.dialog.querySelector('[data-release-notes]');
    if(!notes){
      const empty=document.createElement('p');container.replaceChildren(empty);
      this.ui.text(empty,()=>this.ui.t('No release notes were provided for this release.'));
      return;
    }
    const content=notes;
    let renderer;
    if(customElements.get('ha-markdown')){
      renderer=document.createElement('ha-markdown');
      renderer.content=content;
    }else if(typeof globalThis.loadCardHelpers==='function'){
      // Let HA load its own Markdown component and sanitizer on demand.
      const helpers=await globalThis.loadCardHelpers();
      if(this.disposed)return;
      renderer=helpers.createCardElement({type:'markdown',content});
      renderer.hass=this.networkOptions.getHass?.();
    }else{
      throw localizedError('Markdown rendering is unavailable. Reload Home Assistant and retry.');
    }
    if(!this.disposed)container.replaceChildren(renderer);
  }
  async runEthernetUpdate(){
    try{
      if(!this.allowed())throw localizedError('Administrator access is required');
      const result=await this.networkOptions.updateFirmware(this.updateReview);
      if(!this.disposed)this.updateResult=result;
    }catch(error){if(!this.disposed)this.updateError=error?.messageId||error?.message?error:localizedError('Firmware update could not be confirmed. Check diagnostics before retrying.');}
    finally{this.updatingFirmware=false;if(!this.disposed)this.updateNavigation();}
  }
  close(){if(this.busy)return;this.dispose();this.onClose();}
  dispose(){if(this.disposed)return;this.disposed=true;this.ui.dispose();this.controller?.dispose();this.controller=null;this.dialog.close();this.dialog.remove();}
}
