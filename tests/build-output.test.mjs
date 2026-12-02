import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildOutput,renameWithRetry} from '../scripts/build-output.mjs';

test('publication tolerates temporary Windows directory locks without losing files',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'max-locked-output-'));
 try{
  const source=join(folder,'source'),destination=join(folder,'destination');await writeFile(source,'complete');let attempts=0;
  await renameWithRetry(source,destination,async(from,to)=>{if(++attempts<3){const error=Error('temporary lock');error.code='EBUSY';throw error;}return rename(from,to);});
  assert.equal(attempts,3);assert.equal(await readFile(destination,'utf8'),'complete');
  let failures=0;await assert.rejects(renameWithRetry(source,destination,async()=>{failures++;const error=Error('missing');error.code='ENOENT';throw error;}),{code:'ENOENT'});assert.equal(failures,1);
 }finally{await rm(folder,{recursive:true,force:true});}
});

test('failed staged build preserves the owned output',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'max-output-'));
 try {
  await writeFile(join(folder,'sentinel'),'published');
  await assert.rejects(buildOutput(folder,folder,async stage=>{await writeFile(join(stage,'partial'),'bad');throw Error('invalid catalog');}),/invalid catalog/);
  assert.equal(await readFile(join(folder,'sentinel'),'utf8'),'published');
 } finally {await rm(folder,{recursive:true,force:true});}
});
test('successful staged build replaces owned output and refuses nonempty caller output',async()=>{
 const folder=await mkdtemp(join(tmpdir(),'max-output-'));
 try {
  await writeFile(join(folder,'sentinel'),'published');
  await assert.rejects(buildOutput(folder,join(folder,'other'),async()=>{}),/Output must be empty/);
  await buildOutput(folder,folder,async stage=>{await writeFile(join(stage,'ready'),'valid');});
  assert.equal(await readFile(join(folder,'ready'),'utf8'),'valid');
  await assert.rejects(readFile(join(folder,'sentinel')),/ENOENT/);
 } finally {await rm(folder,{recursive:true,force:true});}
});
