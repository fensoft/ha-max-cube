import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {buildHacs} from '../scripts/build-hacs.mjs';
test('HACS distribution includes complete native panel/wizard/licenses and excludes development/private data',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'max-hacs-test-'));
 try{await buildHacs({output:join(folder,'dist')});const files=(await readdir(join(folder,'dist'),{recursive:true})).map(n=>n.replaceAll('\\','/'));
 for(const file of ['max-cube-card.js','max-schedule-profile.js','max-diagnostics-view.js','max-device-configuration.js','max-backup-settings.js','max-settings-import-core.js','max-name-import-core.js','max-device-recovery.js','max-cube-firmware.js','firmware-templates.js','update-app.js','update.js','samba.js','LICENSE','LICENSE.eq3_max'])assert.ok(files.includes(file),file);
 assert.ok(!files.some(n=>n.endsWith('.html')),'flasher is embedded, with no separate application page');
 assert.ok(!files.some(n=>n.includes('/')),'all HACS assets are at dist root');
 assert.ok(!files.some(n=>/test|\.max$|password|\.git|\.py$/.test(n)));
 const card=await readFile(join(folder,'dist/max-cube-card.js'),'utf8');assert.match(card,/max-name-import\.js\?v=[a-f0-9]{12}/);assert.match(card,/max-cube-firmware\.js\?v=[a-f0-9]{12}/);
 const metadata=JSON.parse(await readFile(new URL('../hacs.json',import.meta.url)));assert.equal(metadata.name,'MAX! Cube - Direct MQTT');assert.ok(!metadata.filename);assert.ok(!metadata.zip_release);
 }finally{await rm(folder,{recursive:true,force:true});}
});
test('packaging validates bundled local application bytes and uses truthful local-build metadata',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'max-hacs-test-'));
 try{const app=join(folder,'CUBE_BL.bin');const bytes=Buffer.alloc(256);bytes.set([0x6c,0,0x9f,0xe5,0x6c,0xf0,0x9f,0xe5]);new DataView(bytes.buffer).setUint32(120,0x104008,true);await writeFile(app,bytes);
 await buildHacs({output:join(folder,'dist'),application:app,version:'test-local'});
 const m=JSON.parse(await readFile(join(folder,'dist/release.json')));assert.equal(m.kind,'local-build');assert.equal(m.files['CUBE_BL.bin'].size,256);assert.match(m.files['CUBE_BL.bin'].sha256,/^[a-f0-9]{64}$/);
 await writeFile(app,Buffer.alloc(64));await assert.rejects(buildHacs({output:join(folder,'bad'),application:app,version:'bad'}),/startup/);
 }finally{await rm(folder,{recursive:true,force:true});}
});
