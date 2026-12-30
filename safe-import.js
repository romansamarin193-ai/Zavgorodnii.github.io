/* Browser + Node: validated task backup imports with recoverable storage writes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.SafeTaskImport=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function parse(text,normalizeTask){
 const backup=JSON.parse(text);
 const list=Array.isArray(backup)?backup:backup&&backup.tasks;
 if(!Array.isArray(list))throw Error('В файле нет списка задач.');
 const tasks=list.map((task,index)=>normalizeTask(task,index));
 const ids=new Set();
 for(const task of tasks){if(ids.has(task.id))throw Error('В резервной копии повторяются идентификаторы задач.');ids.add(task.id);}
 return tasks;
}
function commit({storage,storageKey,previousTasks,nextTasks,extraWrites=[],now=Date.now}){
 if(!Array.isArray(nextTasks))throw Error('Неверный список задач для сохранения.');
 const writes=[{key:storageKey,value:JSON.stringify(nextTasks)},...extraWrites];
 if(new Set(writes.map(x=>x.key)).size!==writes.length||writes.some(x=>typeof x.key!=='string'||typeof x.value!=='string'))throw Error('Неверные параметры сохранения.');
 const original=writes.map(({key})=>({key,value:storage.getItem(key)}));
 const backupValue=original[0].value===null?JSON.stringify(previousTasks):original[0].value;
 const backupKey=storageKey+'-pre-import-'+now()+'-'+Math.random().toString(36).slice(2);
 if(storage.getItem(backupKey)!==null)throw Error('Не удалось создать уникальную резервную копию.');
 storage.setItem(backupKey,backupValue);
 if(storage.getItem(backupKey)!==backupValue)throw Error('Не удалось проверить сохранение контрольной копии.');
 let attempted=-1;
 try{
  for(let i=0;i<writes.length;i++){
   attempted=i;storage.setItem(writes[i].key,writes[i].value);
   if(storage.getItem(writes[i].key)!==writes[i].value)throw Error('Проверка записанных данных не пройдена.');
  }
 }catch(error){
  const failed=[];
  for(let i=attempted;i>=0;i--){
   const {key,value}=original[i];
   try{
    if(value===null)storage.removeItem(key);else storage.setItem(key,value);
    if(storage.getItem(key)!==value)throw Error('Проверка отката не пройдена.');
   }catch(e){failed.push(key);}
  }
  if(failed.length)throw Error('Импорт прерван, автоматический откат не завершён. Не обновляйте страницу: восстановите данные из контрольной копии '+backupKey+'. Причина: '+error.message);
  throw Error('Импорт отменён: '+error.message+'. Прежние данные восстановлены.');
 }
 return {backupKey};
}
return {parse,commit};
});
