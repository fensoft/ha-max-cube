import {mkdir,readFile,writeFile,copyFile,readdir,rm} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {validateApplication} from '../web-flasher/update.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export async function buildHacs({output=join(root,'dist'),application,version,firmwareDirectory}={}){
  output=resolve(output);
  // Only replace the explicitly owned repository dist folder. Other outputs
  // must be new/empty; never recursively remove a caller-supplied location.
  if(output===join(root,'dist'))await rm(output,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  else {try{if((await readdir(output)).length)throw Error('Output must be empty');}catch(error){if(error.code!=='ENOENT')throw error;}}
  let bytes;
  if(application&&firmwareDirectory)throw Error('Choose local application or staged release');
  if(application){if(!version||!/^[A-Za-z0-9._-]{1,64}$/.test(version))throw Error('Provide a build version');bytes=new Uint8Array(await readFile(application));validateApplication(bytes,'CUBE_BL.bin');}
  await mkdir(output,{recursive:true});
  for(const file of ['max-firmware-wizard.js','max-diagnostics.js','max-diagnostics-view.js','max-entity-controls.js','max-cube-card.js','max-cube-firmware.js','max-schedule-editor.js','max-schedule-profile.js','max-device-panel.js','max-device-configuration.js','max-backup-settings.js','max-name-import.js','max-name-import-core.js','max-settings-import-core.js','max-name-backup.js','max-device-recovery.js','LICENSE.eq3_max'])await copyFile(join(root,'frontend',file),join(output,file));
  for(const file of ['firmware-templates.js','app.js','samba.js','release.js','mqtt.js','update.js','update-app.js'])await copyFile(join(root,'web-flasher',file),join(output,file));
  await copyFile(join(root,'LICENSE'),join(output,'LICENSE'));
  await copyFile(join(root,'NOTICE'),join(output,'NOTICE'));
  if(bytes){await writeFile(join(output,'CUBE_BL.bin'),bytes);
    const metadata={kind:'local-build',tag:version,url:'https://github.com/fensoft/a-culfw',files:{'CUBE_BL.bin':{size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}}};
    await writeFile(join(output,'release.json'),JSON.stringify(metadata,null,2)+'\n');
  }
  if(firmwareDirectory){
    const manifest=JSON.parse(await readFile(join(firmwareDirectory,'release.json'),'utf8'));
    if(typeof manifest.tag!=='string'||!manifest.tag||!manifest.url?.startsWith('https://github.com/fensoft/a-culfw/releases/tag/')||!manifest.files?.['CUBE_BL.bin'])throw Error('Invalid staged release metadata');
    const allowed=['bootloader_CUBE.bin','CUBE_BL.bin','CUBEx4_BL.bin'];
    if(Object.keys(manifest.files).some(name=>!allowed.includes(name)))throw Error('Unexpected release filename');

    for(const name of allowed.filter(n=>manifest.files[n])){
      const data=await readFile(join(firmwareDirectory,name)),entry=manifest.files[name];
      if(data.length!==entry.size||createHash('sha256').update(data).digest('hex')!==entry.sha256)throw Error('Staged release checksum mismatch');
      if(name==='CUBE_BL.bin')validateApplication(new Uint8Array(data),name);
      await writeFile(join(output,name),data);
    }
    await writeFile(join(output,'release.json'),JSON.stringify(manifest,null,2)+'\n');
  }
  const files=await readdir(output,{recursive:true});const sums=[];
  const fingerprint=createHash('sha256');
  for(const file of files.sort()){try{fingerprint.update(file.replaceAll('\\','/'));fingerprint.update(await readFile(join(output,file)));}catch(error){if(error.code!=='EISDIR')throw error;}}
  const stamp=fingerprint.digest('hex').slice(0,12);
  // One content-derived revision covers transitive module changes too. HACS
  // refreshes the entry resource; this also refreshes its module graph/tools.
  for(const file of files.filter(name=>/\.js$/.test(name))){
    const path=join(output,file);let source=await readFile(path,'utf8');source=source.replace(/\r\n/g,'\n').replaceAll('../web-flasher/','./');
    source=source.replace(/(['"])(\.\/[\w.-]+\.js)(?:\?[^'"]*)?\1/g,(_,quote,name)=>quote+name+'?v='+stamp+quote);
    await writeFile(path,source);
  }
  for(const file of files.sort()){try{const data=await readFile(join(output,file));sums.push(createHash('sha256').update(data).digest('hex')+'  '+file.replaceAll('\\','/'));}catch(error){if(error.code!=='EISDIR')throw error;}}
  await writeFile(join(output,'SHA256SUMS'),sums.join('\n')+'\n');
  return {output,files:sums.length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const args=process.argv.slice(2),options={};for(let i=0;i<args.length;i+=2){const key={'--application':'application','--version':'version','--firmware-directory':'firmwareDirectory','--output':'output'}[args[i]];if(!key||!args[i+1])throw Error('Usage: node scripts/build-hacs.mjs [--application CUBE_BL.bin --version BUILD | --firmware-directory DIRECTORY] [--output DIRECTORY]');options[key]=args[i+1];}
  console.log(await buildHacs(options));
}
