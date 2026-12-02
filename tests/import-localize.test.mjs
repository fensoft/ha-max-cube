import test from 'node:test';
import assert from 'node:assert/strict';
import {localizeBackupMessage, MESSAGES} from '../frontend/max-name-backup.js';
const translated=(id,values={})=>'FR '+id.replace(/\{(\w+)\}/g,(_,key)=>values[key]);
test('helper errors use complete IDs and named interpolation without changing source contracts',()=>{
 assert.equal(localizeBackupMessage('Duplicate device address in .max backup: ABCDEF',translated),'FR Duplicate device address in .max backup: ABCDEF');
 const seen=[];localizeBackupMessage('The monday profile is empty or invalid and was omitted.',(id,values)=>{seen.push([id,values]);return id;});
 assert.deepEqual(seen,[['monday',undefined],['The {day} profile is empty or invalid and was omitted.',{day:'monday'}]]);
 assert.ok(MESSAGES.includes('Truncated .max backup.'));
 assert.equal(localizeBackupMessage('broker rejected user payload',translated),'broker rejected user payload');
});
