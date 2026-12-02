export function postConversionTurn(api,path,{requestId,instruction,target,local,file,email}) {
  const form = new FormData();
  form.append('requestId',requestId);
  if (instruction) form.append('instruction',instruction);
  if (target) form.append('target',target);
  if (local) form.append('local','1');
  if (file) form.append('file',file);
  if (email) form.append('email',email);
  // Leave the boundary to the browser and override the shared JSON default.
  return api.post(path+'/turns',form,{headers:{'Content-Type':undefined},timeout:180000});
}
