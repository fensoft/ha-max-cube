import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {buildIntegration} from '../scripts/build-integration.mjs';
test('native integration owns complete assets, revisions and checksums without a dashboard resource',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'max-integration-'));
 try{
  const {output}=await buildIntegration({output:join(folder,'frontend')});
  const files=await readdir(output);
  for(const name of ['local-max-cube-panel.js','max-cube-card.js','max-cube-firmware.js','samba.js','LICENSE','LICENSE.eq3_max'])assert.ok(files.includes(name),name);
  const panel=await readFile(join(output,'local-max-cube-panel.js'),'utf8');
  assert.match(panel,/\.\/max-cube-card\.js\?v=[a-f0-9]{12}/);
  const assets=JSON.parse(await readFile(join(output,'asset-manifest.json')));
  assert.match(assets.webcomponent_name,/^local-max-cube-panel-v[a-f0-9]{12}$/);
  assert.ok(panel.includes(`customElements.define('${assets.webcomponent_name}'`));
  for(const name of ['max-device-panel','max-schedule-editor','max-cube-firmware','max-name-import','max-cube-card','local-max-cube-content']){
   assert.equal(assets.elements[name],`${name}-v${assets.revision}`);
   assert.ok(!(await readFile(join(output,name==='local-max-cube-content'?'local-max-cube-panel.js':name+'.js'),'utf8')).includes(`customElements.define('${name}'`));
  }
  for(const line of (await readFile(join(output,'SHA256SUMS'),'utf8')).trim().split('\n')){
   const [expected,name]=line.split('  ');assert.equal(createHash('sha256').update(await readFile(join(output,name))).digest('hex'),expected,name);
  }
  const manifest=JSON.parse(await readFile(new URL('../custom_components/local_max_cube/manifest.json',import.meta.url)));
  assert.deepEqual(manifest.mqtt,['max/bridge/info']);assert.ok(manifest.config_flow);assert.ok(manifest.single_config_entry);
  assert.ok(manifest.dependencies.includes('mqtt'));assert.equal(manifest.domain,'local_max_cube');
 }finally{await rm(folder,{recursive:true,force:true});}
});
