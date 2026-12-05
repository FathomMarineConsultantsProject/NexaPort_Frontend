const xlsx='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function downloadBase64Workbook(content,filename){
 const bytes=Uint8Array.from(atob(content),character=>character.charCodeAt(0));
 const url=URL.createObjectURL(new Blob([bytes],{type:xlsx}));
 const link=document.createElement('a');link.href=url;link.download=filename;
 document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
