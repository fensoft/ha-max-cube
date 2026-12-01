import {mountRecovery} from './app.js?v=20aa84a7e1c3';
import {mountUpdate} from './update-app.js?v=20aa84a7e1c3';
import {probeUpdateCube} from './update.js?v=20aa84a7e1c3';
import {recoveryTemplate,mqttTemplate,updateTemplate} from './firmware-templates.js?v=20aa84a7e1c3';

const MAC=/^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const LABELS=['Prepare','Flash','MQTT','Verify'];
const STYLE=`dialog{box-sizing:border-box;width:min(1040px,calc(100vw - 24px));max-height:calc(100dvh - 32px);overflow:auto;border:1px solid var(--divider-color,#344251);border-radius:18px;padding:24px;color:var(--primary-text-color,#e5edf5);background:var(--card-background-color,#17212d)}dialog::backdrop{background:#0009}.wizard-head,.wizard-nav{display:flex;align-items:center;justify-content:space-between;gap:12px}.wizard-progress{display:flex;gap:8px;list-style:none;padding:0;flex-wrap:wrap}.wizard-progress li{padding:8px 12px;border-radius:20px;font-size:12px;background:var(--secondary-background-color,#1a2734);color:var(--secondary-text-color,#9aaabc)}.wizard-progress [aria-current=step]{background:var(--primary-color,#1686a5);color:var(--text-primary-color,#fff)}.wizard-nav{border-top:1px solid var(--divider-color,#344251);padding-top:16px;margin-top:20px}.wizard-route{display:flex;align-items:flex-start;gap:12px;padding:16px;border:1px solid var(--divider-color,#344251);border-radius:12px;margin:12px 0}.wizard-route input{width:20px;height:20px;flex-shrink:0}.wizard-route strong{display:block}.wizard-route small{display:block;margin-top:5px;line-height:1.5}.wizard-complete{color:var(--success-color,#52bd98)}@media(max-width:600px){dialog{padding:16px}.wizard-progress{gap:4px}.wizard-progress li{padding:7px}}`;

/** A guided wrapper around the existing, independently validated USB tools. */
export class FirmwareWizard {
  constructor(host,{model={},expectedMac='',allowed=()=>false,onClose=()=>{},releaseLoader=null,networkOptions={}}={}){
    this.model=model;this.initialMac=expectedMac;this.allowed=allowed;this.onClose=onClose;
    this.releaseLoader=releaseLoader;
    this.networkOptions=networkOptions;
    this.route=MAC.test(expectedMac)?'update':'install';this.step=0;this.flashVerified=false;this.updateRequested=false;this.mqttSaved=false;this.usbMac='';this.disposed=false;
    this.dialog=document.createElement('dialog');this.dialog.setAttribute('aria-label','Install firmware');
    this.dialog.innerHTML=`<style>${STYLE}</style><div class="wizard-head"><h2>Install firmware</h2><button data-wizard-close aria-label="Close installation wizard">Close</button></div><ol class="wizard-progress">${LABELS.map((label,index)=>`<li data-step-label="${index}">${index+1}. ${label}</li>`).join('')}</ol><div data-wizard-body></div><p data-wizard-message role="status" class="hint"></p><div class="wizard-nav"><button data-back>Back</button><button data-next>Continue</button></div>`;
    this.dialog.querySelector('[data-wizard-close]').onclick=()=>this.close();
    this.dialog.addEventListener('cancel',event=>{event.preventDefault();this.close();});
    this.dialog.querySelector('[data-back]').onclick=()=>this.go(this.step===2&&this.route==='mqtt'?0:this.step-1);
    this.dialog.querySelector('[data-next]').onclick=()=>{
      if(!this.canNext())return;
      if(this.step===3){this.close();return;}
      this.go(this.step===0&&this.route==='mqtt'?2:this.step+1);
    };
    host.append(this.dialog);this.renderStep();this.dialog.showModal();this.dialog.querySelector('[data-wizard-close]').focus();
  }
  get busy(){return !!this.controller?.busy;}
  get connected(){return !!this.controller?.connected;}
  liveMatch(){
    const mac=String(this.model.info?.mac_address||'').toUpperCase();
    const updated=Date.parse(this.model.anchor?.last_updated||'');
    return MAC.test(this.usbMac)&&this.model.connected===true&&mac===this.usbMac&&Number.isFinite(updated)&&Date.now()-updated<100000&&this.model.anchor?.last_updated!==this.reportAtProbe;
  }
  canNext(){
    if(this.disposed||!this.allowed()||this.busy||this.connected)return false;
    if(this.step===0)return (isSecureContext&&!!navigator.serial?.requestPort)||(this.route==='mqtt'&&!!this.networkOptions.networkSetup);
    if(this.step===1)return this.route==='update'?this.updateRequested&&this.dialog.querySelector('[data-update-copied]')?.checked:this.flashVerified;
    if(this.step===2)return MAC.test(this.usbMac)&&(this.mqttSaved||this.liveMatch());
    return this.liveMatch();
  }
  update(model){this.model=model;this.updateNavigation();}
  updateNavigation(){
    if(this.disposed)return;
    const locked=this.busy||this.connected;
    this.dialog.querySelector('[data-back]').disabled=this.step===0||locked;
    this.dialog.querySelector('[data-next]').disabled=!this.canNext();
    this.dialog.querySelector('[data-next]').textContent=this.step===3?'Finish':'Continue';
    this.dialog.querySelector('[data-wizard-close]').disabled=this.busy;
    let message='';
    if(this.step===1)message=this.flashVerified?'Application programmed and read-back verified. Disconnect and reconnect USB with J1 open before continuing.':'Continue is enabled only after both the bootloader and an application have been programmed and verified.';
    if(this.step===1&&this.route==='update')message=this.updateRequested?'Update mode was requested. Copy CUBE_BL.bin to the Cube USB drive, reconnect the running firmware, then confirm below. The wizard cannot observe the file copy.':'Download the GitHub image, verify the Cube USB identity and explicitly enter update mode. This route preserves existing settings.';
    if(this.step===2)message=this.usbMac?(this.identityTransport||'USB')+' Cube identified: '+this.usbMac+'. '+(this.mqttSaved?'Settings saved and read back. Continue to verify the broker connection.':'Readback alone does not confirm the broker connection; save settings or wait for fresh matching discovery.'):'Load or save MQTT settings to identify this Cube over USB serial or Ethernet. No settings are sent until you submit the form.';
    if(this.step===3){
      const match=this.liveMatch();
      message=match?'This same '+(this.identityTransport||'USB')+' Cube is connected through MQTT. Reported firmware: '+String(this.model.info?.firmware||'Unknown')+'. '+(this.model.devices||[]).length+' devices discovered.':'Waiting for a fresh MQTT report from Cube '+(this.usbMac||'not yet identified')+'. Connect Ethernet and check the broker settings. Reports can take about 30 seconds; another Cube cannot complete this check.';
      this.dialog.querySelector('[data-wizard-message]').classList.toggle('wizard-complete',match);
    }
    this.dialog.querySelector('[data-wizard-message]').textContent=message;
  }
  go(step){
    if(this.busy||this.connected||step<0||step>3)return;
    this.controller?.dispose();this.controller=null;this.step=step;this.renderStep();
  }
  renderStep(){
    if(this.step===1)this.flashVerified=false;
    const body=this.dialog.querySelector('[data-wizard-body]');
    this.dialog.querySelector('[data-step-label="1"]').textContent=this.route==='update'?'2. Update':'2. Flash';
    for(const label of this.dialog.querySelectorAll('[data-step-label]')){
      if(Number(label.dataset.stepLabel)===this.step)label.setAttribute('aria-current','step');else label.removeAttribute('aria-current');
    }
    if(this.step===0){
      body.innerHTML=`<h3>Prepare your Cube and this PC</h3><p>Use <strong>desktop Chrome</strong> over HTTPS on the PC connected to the Cube with a USB data cable. Close KiTTY, SAM-BA and other programs using its serial port. No USB operation starts automatically.</p><p data-browser-status class="notice"></p><label class="wizard-route"><input type="radio" name="install-route" value="install" ${this.route==='install'?'checked':''}><span><strong>Install or recover firmware</strong><small>For a Cube with the original firmware, or one in ROM recovery. You will open its case, use J1 to erase/unlock the chip, and explicitly flash a bootloader and application. Original firmware erasure is permanent.</small></span></label><label class="wizard-route"><input type="radio" name="install-route" value="mqtt" ${this.route==='mqtt'?'checked':''}><span><strong>Firmware is already installed</strong><small>Skip flashing and configure MQTT over USB. For an ordinary firmware update, close this wizard and use the existing Firmware update tab to preserve settings.</small></span></label>`;
      body.querySelector('[data-browser-status]').textContent=isSecureContext&&!!navigator.serial?.requestPort?'Web Serial is available. You will choose the USB port yourself at the relevant step.':'Use desktop Chrome for USB flashing, or select already-installed firmware for Ethernet MQTT setup.';
      for(const radio of body.querySelectorAll('[name=install-route]'))radio.onchange=()=>{this.route=radio.value;this.updateNavigation();};
      body.querySelector('[value=mqtt]').parentElement.querySelector('small').textContent='Skip flashing and configure MQTT over USB serial or Ethernet. Ethernet works without Web Serial support.';
      if(this.networkOptions.networkSetup)body.querySelector('[data-browser-status]').textContent+=' Ethernet MQTT setup is also available for an already-flashed Cube.';
      body.querySelector('p').textContent='For USB flashing or serial setup, use desktop Chrome over HTTPS on the PC connected to the Cube, and close other serial programs. Ethernet MQTT setup works through Home Assistant from any browser, without USB. No operation starts automatically.';
      body.querySelector('[value=mqtt]').parentElement.querySelector('strong').textContent='MQTT setup only';
      const option=document.createElement('label');option.className='wizard-route';option.innerHTML=`<input type="radio" name="install-route" value="update" ${this.route==='update'?'checked':''}><span><strong>Update installed firmware</strong><small>Preserve settings and pairings. Download the application from GitHub, verify the USB identity, enter the installed drive bootloader, then copy CUBE_BL.bin to it. No J1 erase is used.</small></span>`;
      body.querySelector('[value=mqtt]').parentElement.before(option);
      option.querySelector('input').onchange=()=>{this.route='update';this.updateNavigation();};
    }else if(this.step===1&&this.route==='update'){
      this.updateRequested=false;
      body.innerHTML='<h3>Update installed firmware</h3>'+updateTemplate+'<label class="check"><input type="checkbox" data-update-copied disabled><span>I copied CUBE_BL.bin to the Cube USB drive and reconnected the running Cube. Continue to verify its reported firmware and MQTT connection.</span></label>';
      body.querySelector('label[for=application]').hidden=true;body.querySelector('#application').hidden=true;
      body.querySelector('#release').textContent='Download from GitHub';body.querySelector('#image-status').textContent='Download and verify the latest official GitHub firmware release.';
      const copied=body.querySelector('[data-update-copied]');copied.onchange=()=>this.updateNavigation();
      this.controller=mountUpdate(body,{expected:this.initialMac||this.usbMac||this.sessionMac||'',releaseLoader:this.releaseLoader,firmwareBase:'./',allowed:()=>!this.disposed&&this.allowed(),changed:()=>queueMicrotask(()=>this.updateNavigation()),onCubeResult:cube=>{this.usbMac=this.sessionMac=cube.mac;this.identityTransport='USB';},onImageChange:()=>{this.updateRequested=false;copied.checked=false;copied.disabled=true;this.updateNavigation();},onUpdateRequest:()=>{this.updateRequested=true;copied.disabled=false;this.reportAtProbe=this.model.anchor?.last_updated;this.updateNavigation();}});
    }else if(this.step===1||this.step===2){
      body.innerHTML=(this.step===1?'<h3>Flash the bootloader and application</h3>':'<h3>Start the firmware and configure MQTT</h3>')+`<div data-recovery ${this.step===2?'hidden':''}>${recoveryTemplate}</div><div data-mqtt ${this.step===1?'hidden':''}>${mqttTemplate}</div>`;
      this.controller=mountRecovery(body,{
        firmwareBase:'./',releaseOnly:true,...this.networkOptions,expectedMac:this.initialMac||this.usbMac||this.sessionMac||'',networkSetup:this.networkOptions.networkSetup?async request=>{const expected=this.initialMac||this.usbMac||this.sessionMac||request.expected_mac;const result=await this.networkOptions.networkSetup({...request,...(expected?{expected_mac:expected}:{})});if(expected&&result.mac!==expected)throw Error('Cube identity mismatch');return result;}:null,releaseLoader:this.releaseLoader,allowed:()=>!this.disposed&&this.allowed(),changed:()=>queueMicrotask(()=>this.updateNavigation()),
        beforeMqtt:async serial=>{
          const cube=await probeUpdateCube(serial);
          const expected=this.initialMac||this.usbMac||this.sessionMac;
          if(expected&&cube.mac!==expected)throw Error('USB identity does not match the selected Cube');
          if(this.disposed||!this.allowed())throw Error('Session ended');
          this.sessionMac=cube.mac;
        },
        onMqttResult:({action,result,transport})=>{if(this.disposed)return;if(result.mac)this.sessionMac=result.mac;this.identityTransport=transport;this.usbMac=this.sessionMac;this.reportAtProbe=this.model.anchor?.last_updated;if(action==='save')this.mqttSaved=true;this.updateNavigation();},
        onFlashStart:()=>{this.flashVerified=false;this.updateNavigation();},
        onImageChange:()=>{this.flashVerified=false;this.updateNavigation();},
        onFlashResult:({application})=>{if(!this.disposed){this.flashVerified=/^(?:cube(?:x4)?_bl|cube_nocredit)\.bin$/i.test(application||'');this.updateNavigation();}},
      });
      if(this.step===1)body.querySelector('#release-status').textContent='Firmware comes from the latest official GitHub release. Download and verify it before flashing.';
    }else{
      body.innerHTML='<h3>Verify this Cube in Home Assistant</h3><p>Keep Ethernet connected, leave J1 open, and allow the firmware to connect to the local broker used by Home Assistant. This check compares the MQTT Cube MAC with the identity read through your selected connection and waits for a new report.</p><p>Finish confirms discovery of the same running Cube. Check the reported firmware version before considering an update complete. Sleeping devices can appear after their next radio report.</p>';
    }
    this.updateNavigation();
  }
  close(){if(this.busy)return;this.dispose();this.onClose();}
  dispose(){if(this.disposed)return;this.disposed=true;this.controller?.dispose();this.controller=null;this.dialog.close();this.dialog.remove();}
}
