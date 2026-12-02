/* Finish validation and generation before replacing published assets. */
import {mkdir,mkdtemp,readdir,rename,rm} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';

// Windows indexers and sync clients can briefly lock newly populated folders.
// Keep publication atomic while allowing those locks to clear.
export async function renameWithRetry(from,to,operation=rename){
  for(let attempt=0;;attempt++){
    try{return await operation(from,to);}
    catch(error){
      if(attempt>=29||!['EBUSY','EPERM','EACCES','ENOTEMPTY'].includes(error.code))throw error;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }
}

export async function buildOutput(output,ownedOutput,populate){
  output=resolve(output);
  const owned=output===resolve(ownedOutput);
  let exists=true;
  try{const files=await readdir(output);if(!owned&&files.length)throw Error('Output must be empty');}
  catch(error){if(error.code!=='ENOENT')throw error;exists=false;}
  await mkdir(dirname(output),{recursive:true});
  const stage=await mkdtemp(join(dirname(output),'.max-build-'));
  const backup=stage+'-previous';
  let backedUp=false,published=false;
  try{
    const result=await populate(stage);
    if(exists){await renameWithRetry(output,backup);backedUp=true;}
    try{await renameWithRetry(stage,output);}catch(error){if(backedUp){await renameWithRetry(backup,output);backedUp=false;}throw error;}
    published=true;
    return {...result,output};
  }finally{
    await rm(stage,{recursive:true,force:true,maxRetries:10,retryDelay:100});
    if(backedUp&&published)await rm(backup,{recursive:true,force:true,maxRetries:10,retryDelay:100});
  }
}
