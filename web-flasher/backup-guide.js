/* Original-firmware configuration export, not a firmware or raw-memory backup. */
export const MAX_BACKUP_URL='https://www.dmitry-kazakov.de/ada/max_home_automation.htm';
export const MESSAGES=[
  'Before the first flash',
  'Create a .max backup',
  'Before J1 or erasing, save a .max backup with MAX! home automation while the original firmware still runs.',
  "Download and open the tool on the Cube's local network.",
  'Select your Cube, or add its IP if discovery fails.',
  'Wait for rooms, devices, weekly schedules and settings to finish loading.',
  'Click Save configuration to save the selected Cube as a .max file.',
  'Keep the file and close the tool before flashing.',
  'After migration, preview this file in Backups before choosing any restore action.',
  'A .max backup saves configuration, not firmware or a complete flash image.',
];
const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Dynamic keys are explicitly inventoried in MESSAGES, not literal markup keys.
const i18nAttribute='data-i18n';
const text=(tag,message,attributes='')=>`<${tag} ${i18nAttribute}="${escape(message)}" ${attributes}>${escape(message)}</${tag}>`;
export function configurationBackupGuide({initial=false,compact=false}={}){
  return `<aside data-max-backup-guide role="note" class="max-backup-guide${initial?' max-backup-initial':''}">
    <style>.max-backup-guide{border:1px solid var(--divider-color,#455);border-inline-start:3px solid var(--primary-color,#40a9c9);border-radius:10px;padding:12px;margin:12px 0;max-width:100%;font-size:13px;line-height:1.55}.max-backup-guide.max-backup-initial{border-inline-start-color:var(--warning-color,#eeae57)}.max-backup-initial>strong{color:var(--warning-color,#eeae57)}.max-backup-guide strong{display:block;font-size:14px}.max-backup-guide p{margin:8px 0}.max-backup-guide a{color:var(--primary-color,#40a9c9);overflow-wrap:anywhere}.max-backup-guide summary{min-height:44px;padding:10px 0;cursor:pointer;line-height:1.5}.max-backup-guide ol{padding-inline-start:22px;margin:8px 0}.max-backup-guide li+li{margin-top:7px}.max-backup-guide .max-backup-limit{font-size:12px;color:var(--secondary-text-color,#9aabbc)}.max-backup-guide a:focus-visible,.max-backup-guide summary:focus-visible{outline:2px solid var(--primary-color,#40a9c9);outline-offset:3px}</style>
    ${initial?text('strong',MESSAGES[0])+text('p',MESSAGES[2]):''}
    <p><a href="${MAX_BACKUP_URL}" target="_blank" rel="noopener noreferrer">MAX! home automation — Dmitry Kazakov ↗</a></p>
    <details data-max-backup-instructions ${initial&&!compact?'open':''}>
      ${text('summary',MESSAGES[1])}<ol>${MESSAGES.slice(3,8).map(message=>text('li',message)).join('')}</ol>
      ${text('p',MESSAGES[8])}
    </details>
    ${text('p',MESSAGES[9],'class="max-backup-limit"')}
  </aside>`;
}
