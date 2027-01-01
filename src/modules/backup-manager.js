// Stateful local/cloud backup orchestration and settings-panel UI.
export function createBackupManager({
 window, document, Blob, URL, FileReader, location, CAT_fileStorage, alert, confirm, console, setValue,
 backupFileName='steam_highlighted_games.json', autoBackupInterval=21600000,
 createSnapshot, createPayload, serialize, restore, getSteamApiKey, saveSteamApiKey,
 clearMetadataCache, testSteamApiKey, isCrackedGamesPage, showCrackedGamesPage
}) {
 let autoBackupInProgress=false;
 function findCloudBackupFile(files){return Array.isArray(files)?files.find(file=>file&&file.name===backupFileName)||null:null;}
 function uploadBackup(isAuto=false,dataToUpload=createSnapshot(),onComplete=null){
  try {
   const blob=new Blob([JSON.stringify(createPayload(dataToUpload))],{type:'application/json'});
   CAT_fileStorage('upload',{path:backupFileName,data:blob,onload:()=>{
    setValue('lastBackupTime',Date.now());
    if(isAuto)console.log('☁️ [Auto Backup] 로컬 데이터와 클라우드 데이터가 달라 클라우드 백업을 갱신했습니다.');
    else alert('성공적으로 클라우드에 백업을 완료했습니다!');
    if(typeof onComplete==='function')onComplete(true);
   },onerror:err=>{
    if(isAuto)console.error('☁️ [Auto Backup] 자동 백업 업로드 실패:',err);
    else alert('백업 업로드 실패: '+JSON.stringify(err));
    if(typeof onComplete==='function')onComplete(false);
   }});
  } catch(error){
   if(!isAuto)alert('백업 데이터 생성 오류: '+error.message);
   else console.error('☁️ [Auto Backup] 백업 데이터 생성 실패:',error);
   if(typeof onComplete==='function')onComplete(false);
  }
 }
 function checkAndAutoBackup(){
  if(autoBackupInProgress)return;
  let localSnapshot;
  try{localSnapshot=createPayload(createSnapshot());}
  catch(error){console.error('☁️ [Auto Backup] 로컬 데이터 형식이 올바르지 않아 비교를 중단했습니다.',error);return;}
  autoBackupInProgress=true;let completed=false;
  const finish=()=>{if(completed)return;completed=true;autoBackupInProgress=false;};
  try{
   CAT_fileStorage('list',{path:'',onload:files=>{
    try{
     const backupFile=findCloudBackupFile(files);
     if(!backupFile){console.log('☁️ [Auto Backup] 클라우드 백업 파일이 없어 새 백업을 생성합니다.');uploadBackup(true,localSnapshot,finish);return;}
     CAT_fileStorage('download',{file:backupFile,onload:blob=>{
      const reader=new FileReader();
      reader.onload=event=>{
       try{
        const cloudData=JSON.parse(event.target.result);
        if(serialize(localSnapshot)!==serialize(cloudData)){console.log('☁️ [Auto Backup] 로컬/클라우드 데이터 차이를 확인했습니다. 클라우드 백업을 갱신합니다.');uploadBackup(true,localSnapshot,finish);}
        else{console.log('☁️ [Auto Backup] 로컬 데이터와 클라우드 데이터가 같습니다. 백업을 생략합니다.');finish();}
       }catch(error){console.error('☁️ [Auto Backup] 클라우드 백업 데이터가 손상되었거나 형식이 올바르지 않아 자동 덮어쓰기를 중단했습니다.',error);finish();}
      };
      reader.onerror=()=>{console.error('☁️ [Auto Backup] 클라우드 백업 파일을 읽지 못했습니다.');finish();};
      try{reader.readAsText(blob);}catch(error){console.error('☁️ [Auto Backup] 클라우드 백업 파일을 읽지 못했습니다.',error);finish();}
     },onerror:error=>{console.error('☁️ [Auto Backup] 클라우드 백업 다운로드 실패:',error);finish();}});
    }catch(error){console.error('☁️ [Auto Backup] 클라우드 파일 확인 중 오류가 발생했습니다.',error);finish();}
   },onerror:error=>{console.error('☁️ [Auto Backup] 클라우드 파일 목록 조회 실패:',error);finish();}});
  }catch(error){console.error('☁️ [Auto Backup] 클라우드 백업 확인을 시작하지 못했습니다.',error);finish();}
 }
 function restoreCloudBackup(){
  CAT_fileStorage('list',{path:'',onload:files=>{
   const backupFile=findCloudBackupFile(files);
   if(!backupFile){alert('클라우드 저장소에서 백업 파일을 찾을 수 없습니다. 먼저 백업을 진행해 주세요.');return;}
   CAT_fileStorage('download',{file:backupFile,onload:blob=>{
    const reader=new FileReader();
    reader.onload=event=>{
     try{
      const data=JSON.parse(event.target.result);
      if(confirm('기존 데이터에 클라우드 백업 데이터를 합치시겠습니까? (취소 시 기존 데이터 덮어쓰기)'))restore(data,true);
      else if(confirm('기존 데이터를 완전히 지우고 클라우드 데이터로 대체하시겠습니까?'))restore(data,false);
      else return;
      alert('성공적으로 복원되었습니다!');location.reload();
     }catch(error){alert('백업 데이터 파일을 읽는 중 오류가 발생했습니다: '+error.message);}
    };reader.readAsText(blob);
   },onerror:error=>alert('백업 파일 다운로드 실패: '+JSON.stringify(error))});
  },onerror:error=>alert('파일 목록 조회 실패: '+JSON.stringify(error))});
 }
 function downloadLocalBackup(){
  try{
   const blob=new Blob([JSON.stringify(createPayload(createSnapshot()),null,4)],{type:'application/json'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=backupFileName;document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);
  }catch(error){alert('로컬 백업 생성 실패: '+error.message);}
 }
 function restoreLocalBackup(){
  const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
  input.onchange=event=>{
   const file=event.target.files&&event.target.files[0];if(!file)return;
   const reader=new FileReader();
   reader.onload=loadEvent=>{
    try{
     const data=JSON.parse(loadEvent.target.result);
     if(confirm('기존 데이터에 로컬 백업 데이터를 합치시겠습니까? (취소 시 기존 데이터 덮어쓰기)'))restore(data,true);
     else if(confirm('기존 데이터를 완전히 지우고 로컬 데이터로 대체하시겠습니까?'))restore(data,false);
     else return;
     alert('성공적으로 복원되었습니다!');location.reload();
    }catch(error){alert('파일 파싱 실패: 유효한 백업 파일이 아닙니다.');}
   };reader.readAsText(file);
  };input.click();
 }
 const icons={
  cloudUpload:'<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M16 44h31a10 10 0 0 0 0-20 16 16 0 0 0-30-3 12 12 0 0 0-1 23Z" fill="none" stroke="#a9c7dc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 39V25m-7 7 7-7 7 7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cloudDownload:'<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M16 44h31a10 10 0 0 0 0-20 16 16 0 0 0-30-3 12 12 0 0 0-1 23Z" fill="none" stroke="#a9c7dc" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M32 24v15m-7-7 7 7 7-7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  folderDownload:'<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M7 18h19l5 6h26v26H7Z" fill="#243b4e" stroke="#a9c7dc" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 29v14m-7-7 7 7 7-7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  folderUpload:'<svg viewBox="0 0 64 64" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><path d="M7 18h19l5 6h26v26H7Z" fill="#243b4e" stroke="#a9c7dc" stroke-width="3.2" stroke-linejoin="round"/><path d="M32 43V29m-7 7 7-7 7 7" fill="none" stroke="#66c0f4" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
 };
 function closeBackupPanel(){const overlay=document.getElementById('cracked_backup_overlay');if(overlay)overlay.remove();document.removeEventListener('keydown',handleBackupPanelKeydown,true);}
 function handleBackupPanelKeydown(event){if(event.key==='Escape')closeBackupPanel();}
 function createBackupAction(icon,label,description,action){
  const button=document.createElement('button');button.type='button';button.className='backup-action';
  const iconContainer=document.createElement('span');iconContainer.className='backup-action-icon';iconContainer.innerHTML=icon;
  const textContainer=document.createElement('span'),labelElement=document.createElement('span'),descriptionElement=document.createElement('span');
  labelElement.className='backup-action-label';labelElement.textContent=label;
  descriptionElement.className='backup-action-description';descriptionElement.textContent=description;
  textContainer.append(labelElement,descriptionElement);button.append(iconContainer,textContainer);
  button.addEventListener('click',()=>{closeBackupPanel();action();});return button;
 }
 function createSteamApiKeySection(){
  const section=document.createElement('div');section.className='steam-api-key-section';
  const label=document.createElement('label');label.className='steam-api-key-label';label.textContent='Steam Web API 키';label.htmlFor='steam_web_api_key_input';
  const row=document.createElement('div');row.className='steam-api-key-row';
  const input=document.createElement('input');input.id='steam_web_api_key_input';input.className='steam-api-key-input';
  input.type='password';input.autocomplete='off';input.spellcheck=false;input.placeholder='Steam Web API Key 입력';input.value=getSteamApiKey();
  const saveButton=document.createElement('button');saveButton.type='button';saveButton.className='steam-api-key-save';saveButton.textContent='저장';
  const status=document.createElement('span');status.className='steam-api-key-status';
  status.textContent=getSteamApiKey()?'API 키가 이 브라우저의 Tampermonkey 저장소에 저장되어 있습니다.\n클라우드·로컬 백업에는 포함되지 않습니다. 키를 변경하려면 새 키를 입력하세요.':'Steam Web API 키가 필요합니다. 발급: https://steamcommunity.com/dev · 키는 클라우드·로컬 백업에 포함되지 않습니다.';
  saveButton.addEventListener('click',async()=>{
   const value=input.value.trim();saveSteamApiKey(value);clearMetadataCache();
   if(!value){status.textContent='API 키를 삭제했습니다.';if(isCrackedGamesPage())showCrackedGamesPage();return;}
   saveButton.disabled=true;saveButton.textContent='확인 중...';status.textContent='Steam Web API 연결을 확인하고 있습니다.';
   try{await testSteamApiKey();status.textContent='Steam Web API 연결 성공. 메타데이터를 불러올 수 있습니다.';if(isCrackedGamesPage())showCrackedGamesPage();}
   catch(error){status.textContent='저장은 완료했지만 API 연결에 실패했습니다: '+error.message;}
   finally{saveButton.disabled=false;saveButton.textContent='저장';}
  });
  input.addEventListener('keydown',event=>{if(event.key==='Enter')saveButton.click();});
  row.append(input,saveButton);section.append(label,row,status);return section;
 }
 function openBackupPanel(){
  closeBackupPanel();
  const overlay=document.createElement('div');overlay.id='cracked_backup_overlay';
  overlay.addEventListener('click',event=>{if(event.target===overlay)closeBackupPanel();});
  const dialog=document.createElement('section');dialog.id='cracked_backup_dialog';
  dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label','설정');
  const header=document.createElement('div');header.className='backup-dialog-header';
  const title=document.createElement('h2');title.className='backup-dialog-title';title.textContent='설정';
  const closeButton=document.createElement('button');closeButton.type='button';closeButton.className='backup-dialog-close';closeButton.textContent='×';
  closeButton.setAttribute('aria-label','닫기');closeButton.addEventListener('click',closeBackupPanel);header.append(title,closeButton);
  const content=document.createElement('div');content.className='backup-dialog-content';
  content.append(
   createBackupAction(icons.cloudUpload,'클라우드 백업','로컬 데이터를 클라우드에 저장',()=>uploadBackup(false)),
   createBackupAction(icons.cloudDownload,'클라우드 복원','클라우드 백업 데이터를 가져오기',restoreCloudBackup),
   createBackupAction(icons.folderDownload,'로컬 백업','JSON 백업 파일 다운로드',downloadLocalBackup),
   createBackupAction(icons.folderUpload,'로컬 복원','JSON 백업 파일 불러오기',restoreLocalBackup)
  );
  const apiKeySection=createSteamApiKeySection();
  const footer=document.createElement('div');footer.className='backup-dialog-footer';
  footer.textContent='Steam API 키는 이 브라우저의 Tampermonkey 저장소에만 보관되며 클라우드·로컬 백업 파일에는 포함되지 않습니다.';
  dialog.append(header,content,apiKeySection,footer);overlay.appendChild(dialog);document.body.appendChild(overlay);
  document.addEventListener('keydown',handleBackupPanelKeydown,true);closeButton.focus();
 }
 return Object.freeze({
  checkAndAutoBackup,openBackupPanel,restoreCloudBackup,downloadLocalBackup,restoreLocalBackup,
  getBackupFileName:()=>backupFileName,getAutoBackupInterval:()=>autoBackupInterval
 });
}
