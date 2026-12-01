/* Build the HACS Integration, preserving the existing validated asset pipeline. */
import {mkdir,readdir,readFile,copyFile,writeFile,rm} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {buildHacs} from './build-hacs.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const component=join(root,'custom_components/local_max_cube');
export async function buildIntegration(options={}){
  // Only regenerate the integration's explicitly owned frontend directory.
  const output=options.output?resolve(options.output):join(component,'frontend');
  if(output===join(component,'frontend'))await rm(output,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  await buildHacs({...options,output});
  // Include the native entry in the revision before rewriting its module graph.
  await copyFile(join(root,'frontend/local-max-cube-panel.js'),join(output,'local-max-cube-panel.js'));
  const files=(await readdir(output)).filter(name=>name!=='SHA256SUMS').sort();
  const fingerprint=createHash('sha256');
  for(const name of files){fingerprint.update(name);fingerprint.update(await readFile(join(output,name)));}
  const stamp=fingerprint.digest('hex').slice(0,12);
  const names=['local-max-cube-panel','local-max-cube-content','max-cube-card','max-device-panel','max-schedule-editor','max-cube-firmware','max-name-import'];
  const elements=Object.fromEntries(names.map(name=>[name,`${name}-v${stamp}`]));
  for(const name of files.filter(name=>name.endsWith('.js'))){
    let source=(await readFile(join(output,name),'utf8')).replace(/\r\n/g,'\n');
    source=source.replace(/(['"])(\.\/[\w.-]+\.js)(?:\?[^'"]*)?\1/g,(_,quote,path)=>quote+path+'?v='+stamp+quote);
    // Custom-element names are immutable in a browser session. Give every build
    // its own complete element graph, including dynamically created children.
    source=source.replace(new RegExp('('+names.join('|')+')(?![\\w.-])','g'),name=>elements[name]);
    await writeFile(join(output,name),source);
  }
  await writeFile(join(output,'asset-manifest.json'),JSON.stringify({revision:stamp,webcomponent_name:elements['local-max-cube-panel'],elements},null,2)+'\n');
  const sums=[];
  for(const name of (await readdir(output)).filter(n=>n!=='SHA256SUMS').sort()){
    sums.push(createHash('sha256').update(await readFile(join(output,name))).digest('hex')+'  '+name);
  }
  await writeFile(join(output,'SHA256SUMS'),sums.join('\n')+'\n');
  await mkdir(join(component,'translations'),{recursive:true});
  await copyFile(join(component,'strings.json'),join(component,'translations/en.json'));
  return {output,files:sums.length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const options={},args=process.argv.slice(2);
  for(let i=0;i<args.length;i+=2){const key={'--output':'output','--application':'application','--version':'version','--firmware-directory':'firmwareDirectory'}[args[i]];if(!key||!args[i+1])throw Error('Unknown or incomplete build option');options[key]=args[i+1];}
  console.log(await buildIntegration(options));
}
