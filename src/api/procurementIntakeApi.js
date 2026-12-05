import axiosClient from './axiosClient';
const base='/procurement/intake';
export const extractPastedProcurementText=async(id,text,kind,signal)=>
 (await axiosClient.post(`${base}/${id}/pasted-text-extraction`,{text,kind},{timeout:60000,signal})).data.data;
export const listIntakes=async()=>(await axiosClient.get(base)).data.data;
export const createIntake=async(title)=>(await axiosClient.post(base,{title})).data.data;
export const deleteIntake=async(id,expectedVersion)=>(await axiosClient.delete(`${base}/${id}`,{data:{expectedVersion}})).data.data;
export const updateIntakeTitle=async(id,title,expectedVersion)=>(await axiosClient.patch(`${base}/${id}/title`,{title,expectedVersion})).data.data;
export const getIntake=async(id)=>(await axiosClient.get(`${base}/${id}`)).data.data;
const conversionBlob=async promise=>{try{return(await promise).data}catch(error){const data=error.response?.data;if(data instanceof Blob&&data.type.includes('json')){const response=JSON.parse(await data.text());throw new Error(response.message||'PDF conversion failed',{cause:error})}throw error}};
export const convertRequisitionPdf=async(id,draft)=>conversionBlob(axiosClient.post(`${base}/${id}/convert-pdf`,draft,{responseType:'blob',timeout:60000}));
export const getStageStates=async id=>(await axiosClient.get(`${base}/${id}/stages`)).data.data;
export const addManualItem=async(id,body)=>(await axiosClient.post(`${base}/${id}/manual-items`,body)).data.data;
export const updateManualItem=async(id,itemId,body)=>(await axiosClient.put(`${base}/${id}/manual-items/${itemId}`,body)).data.data;
export const removeManualItem=async(id,itemId)=>(await axiosClient.delete(`${base}/${id}/manual-items/${itemId}`)).data.data;
export const listAttachments=async id=>(await axiosClient.get(`${base}/${id}/attachments`)).data.data;
export async function uploadAttachment(id,file,targetKind,targetId,includeSupplierRfq=false){
 const staged=(await axiosClient.post(`${base}/${id}/attachments`,{filename:file.name,size:file.size,targetKind,targetId,includeSupplierRfq})).data.data;
 const uploaded=await fetch(staged.uploadUrl,{method:'PUT',headers:{'Content-Type':staged.contentType},body:file});
 if(!uploaded.ok)throw new Error(`Private attachment upload failed (${uploaded.status})`);
 return (await axiosClient.post(`${base}/${id}/attachments/${staged.id}/confirm`)).data.data;
}
export const attachmentDownload=async(id,attachmentId)=>(await axiosClient.get(`${base}/${id}/attachments/${attachmentId}/download`)).data.data;
export const setRfqAttachment=async(id,attachmentId,include)=>(await axiosClient.patch(`${base}/${id}/attachments/${attachmentId}/rfq`,{include})).data.data;
export const getRfqLinkSettings=async id=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/link-settings`)).data.data;
export const saveRfqLinkSettings=async(id,settings)=>(await axiosClient.put(`${base}/${id}/supplier-rfqs/link-settings`,settings)).data.data;
export const listRfqLinks=async(id,documentId)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/documents/${documentId}/links`)).data.data;
export const revokeRfqLink=async(id,documentId,linkId)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/documents/${documentId}/links/${linkId}/revoke`)).data.data;
export const createCopyableRfqLink=async(id,documentId,attachmentId)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/documents/${documentId}/links`,{attachmentId})).data.data;
export const removeAttachment=async(id,attachmentId)=>(await axiosClient.delete(`${base}/${id}/attachments/${attachmentId}`)).data.data;
export const markSupplierAlternative=async(id,lineId,alternative)=>(await axiosClient.patch(`${base}/${id}/supplier-offers/${lineId}/alternative`,{alternative})).data.data;
export const supplierRfqPackage=async(id,documentId)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/documents/${documentId}/package`)).data.data;
export const listClientAttachments=async(id,quoteId)=>(await axiosClient.get(`${base}/${id}/client-quotations/${quoteId}/attachments`)).data.data;
export const selectClientAttachments=async(id,quoteId,attachmentIds)=>(await axiosClient.put(`${base}/${id}/client-quotations/${quoteId}/attachments`,{attachmentIds,confirmedNoSupplierPricing:true})).data.data;
export const clientQuotationPackage=async(id,quoteId)=>(await axiosClient.get(`${base}/${id}/client-quotations/${quoteId}/package`)).data.data;
export const saveIntakeDetails=async(id,changes,expectedVersion)=>(await axiosClient.patch(`${base}/${id}/details`,{changes,expectedVersion})).data.data;
export const saveIntakeItem=async(id,itemId,changes)=>(await axiosClient.patch(`${base}/${id}/items/${itemId}`,{changes})).data.data;
export const saveBrowserExtraction=async(id,payload)=>(await axiosClient.post(`${base}/${id}/browser-extraction`,payload)).data.data;
export const downloadIntakeDocument=async(id,documentId)=>(await axiosClient.get(`${base}/${id}/documents/${documentId}`,{responseType:'blob'})).data;
export const reprocessIntakeDocument=async(id,documentId)=>(await axiosClient.post(`${base}/${id}/documents/${documentId}/reprocess`)).data.data;
export const removeIntakeDocument=async(id,documentId)=>(await axiosClient.delete(`${base}/${id}/documents/${documentId}`)).data.data;
export const resolveIntakeWarning=async(id,warningId)=>(await axiosClient.post(`${base}/${id}/warnings/${warningId}/resolve`)).data.data;
export const markIntakeReviewed=async(id)=>(await axiosClient.post(`${base}/${id}/review`)).data.data;
export const listSupplierRfqs=async(id)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs`)).data.data;
export const getRfqPolicy=async(id)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/policy`)).data.data;
export const getRfqDisclosureAccess=async(id)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/disclosure-access`)).data.data;
export const getMyRfqBranding=async(id)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/my-branding`)).data.data;
export const saveMyRfqBranding=async(id,body)=>(await axiosClient.put(`${base}/${id}/supplier-rfqs/my-branding`,body)).data.data;
export const uploadMyRfqLogo=async(id,file)=>{const form=new FormData();form.append('logo',file);return(await axiosClient.post(`${base}/${id}/supplier-rfqs/my-branding/logo`,form,{headers:{'Content-Type':undefined}})).data.data};
export const removeMyRfqLogo=async(id)=>(await axiosClient.delete(`${base}/${id}/supplier-rfqs/my-branding/logo`)).data.data;
export const downloadMyRfqLogo=async(id)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/my-branding/logo`,{responseType:'blob'})).data;
export const addDirectoryContact=async(id,body)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/directory`,body)).data.data;
export const generateRfqForRecipient=async(id,body)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/generate`,body)).data.data;
export const listReceivedQuotations=async(id)=>(await axiosClient.get(`${base}/${id}/received-quotations`)).data.data;
export const convertQuotationPdf=async(id,draft)=>conversionBlob(axiosClient.post(`${base}/${id}/received-quotations/convert-pdf`,draft,{responseType:'blob',timeout:60000}));
export async function extractReceivedQuotation(id,file,aiReview=false){
 const path=`${base}/${id}/received-quotations`;
 const hosted=import.meta.env.PROD||import.meta.env.VITE_API_MODE!=='local';
 if(hosted&&file.size>4*1024*1024){
  const stage=(await axiosClient.post(`${path}/extraction-upload`,{size:file.size,filename:file.name})).data.data;
  const uploaded=await fetch(stage.uploadUrl,{method:'PUT',headers:{'Content-Type':stage.contentType},body:file});
  if(!uploaded.ok)throw new Error(`Private document staging failed (${uploaded.status})`);
  return (await axiosClient.post(`${path}/extract-staged`,{key:stage.key,aiReview},{timeout:115000})).data.data;
 }
 const form=new FormData();form.append('file',file);
 return (await axiosClient.post(`${path}/extract`,form,{headers:{'Content-Type':undefined,...(aiReview?{'X-Procurement-AI-Review':'1'}:{})},timeout:115000})).data.data;
}
export const getQuotationFallbackKit=async sourceFilename=>(await axiosClient.post(`${base}/quotation-fallback-kit`,{sourceFilename},{timeout:30000})).data.data;
export const exportReviewedQuotation=async(id,payload)=>(await axiosClient.post(`${base}/${id}/received-quotations/export-workbook`,payload,{timeout:60000})).data.data;
export const getReceivedQuotation=async(id,quoteId)=>(await axiosClient.get(`${base}/${id}/received-quotations/${quoteId}`)).data.data;
export const deleteReceivedQuotation=async(id,quoteId)=>(await axiosClient.delete(`${base}/${id}/received-quotations/${quoteId}`)).data.data;
export const saveExtractedQuotation=async(id,body,quoteId=null)=>(await axiosClient.post(quoteId?`${base}/${id}/received-quotations/${quoteId}/revisions`:`${base}/${id}/received-quotations/extracted`,body,{timeout:30000})).data.data;
export const recordReceivedQuotation=async(id,body)=>(await axiosClient.post(`${base}/${id}/received-quotations`,body)).data.data;
export const getComparison=async(id)=>(await axiosClient.get(`${base}/${id}/comparison`)).data.data;
export const getComparisonTestMode=async(id)=>(await axiosClient.get(`${base}/${id}/comparison/test-mode`)).data.data;
export const getComparisonRates=async(id,target)=>(await axiosClient.get(`${base}/${id}/comparison/rates`,{params:{target}})).data.data;
export const saveComparisonMatches=async(id,body)=>(await axiosClient.post(`${base}/${id}/comparison/matches`,body)).data.data;
export const previewComparison=async(id,body)=>(await axiosClient.post(`${base}/${id}/comparison/preview`,body)).data.data;
export const previewClientQuotation=async(id,body)=>(await axiosClient.post(`${base}/${id}/client-quotations/preview`,body)).data.data;
export const previewComparisonRate=async(id,body)=>(await axiosClient.post(`${base}/${id}/comparison/fx/preview`,body)).data.data;
export const saveComparisonRate=async(id,body)=>(await axiosClient.post(`${base}/${id}/comparison/fx`,body)).data.data;
export const getClientPricingPolicy=async id=>(await axiosClient.get(`${base}/${id}/client-pricing-policy`)).data.data;
export const saveClientPricingPolicy=async(id,body)=>(await axiosClient.put(`${base}/${id}/client-pricing-policy`,body)).data.data;
export const getClientQuotations=async id=>(await axiosClient.get(`${base}/${id}/client-quotations`)).data.data;
export const saveClientQuotation=async(id,body)=>(await axiosClient.post(`${base}/${id}/client-quotations`,body)).data.data;
export const approveClientQuotation=async(id,quoteId)=>(await axiosClient.post(`${base}/${id}/client-quotations/${quoteId}/approve`)).data.data;
export const issueClientQuotation=async(id,quoteId)=>(await axiosClient.post(`${base}/${id}/client-quotations/${quoteId}/issue`)).data.data;
export const downloadClientQuotation=async(id,quoteId,format)=>(await axiosClient.get(`${base}/${id}/client-quotations/${quoteId}/${format}`,{responseType:'blob'})).data;
export const getClientPos=async id=>(await axiosClient.get(`${base}/${id}/client-po`)).data.data;
export const saveClientPo=async(id,body)=>(await axiosClient.post(`${base}/${id}/client-po`,body)).data.data;
export const acceptClientPo=async(id,poId)=>(await axiosClient.post(`${base}/${id}/client-po/${poId}/accept`)).data.data;
export const getSupplierPos=async id=>(await axiosClient.get(`${base}/${id}/supplier-pos`)).data.data;
export const issueSupplierPos=async(id,body)=>(await axiosClient.post(`${base}/${id}/supplier-pos/issue`,body)).data.data;
export const downloadSupplierPo=async(id,poId)=>(await axiosClient.get(`${base}/${id}/supplier-pos/${poId}/pdf`,{responseType:'blob'})).data;
export const acceptClientQuotation=async(id,quoteId)=>(await axiosClient.post(`${base}/${id}/client-quotations/${quoteId}/client-accept`,{confirmed:true})).data.data;
export const generateSupplierPoDrafts=async(id,body)=>(await axiosClient.post(`${base}/${id}/supplier-pos/drafts`,body)).data.data;
export const downloadSupplierPoDraft=async(id,poId)=>(await axiosClient.get(`${base}/${id}/supplier-pos/drafts/${poId}/pdf`,{responseType:'blob'})).data;
export const saveComparisonRevision=async(id,body)=>(await axiosClient.post(`${base}/${id}/comparison/revisions`,body)).data.data;
export const updateRfqPolicy=async(id,body)=>(await axiosClient.put(`${base}/${id}/supplier-rfqs/policy`,body,{timeout:20000})).data.data;
export const uploadRfqLogo=async(id,file)=>{const form=new FormData();form.append('logo',file);return(await axiosClient.post(`${base}/${id}/supplier-rfqs/policy/logo`,form,{headers:{'Content-Type':undefined},timeout:20000})).data.data};
export const removeRfqLogo=async(id)=>(await axiosClient.delete(`${base}/${id}/supplier-rfqs/policy/logo`,{timeout:20000})).data.data;
export const downloadRfqLogo=async(id)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/policy/logo`,{responseType:'blob'})).data;
export const addSupplierContact=async(id,body)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/contacts`,body)).data.data;
export const generateSupplierRfq=async(id,rfqId,body)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/${rfqId}/generate`,body)).data.data;
export const markSupplierRfqStatus=async(id,rfqId,status)=>(await axiosClient.post(`${base}/${id}/supplier-rfqs/${rfqId}/status`,{status})).data.data;
export const downloadSupplierRfq=async(id,documentId)=>(await axiosClient.get(`${base}/${id}/supplier-rfqs/documents/${documentId}`,{responseType:'blob'})).data;

export async function extractRequisitionWithAi(id,file,signal){
 const form=new FormData();
 form.append('file',file);
 return (await axiosClient.post(`${base}/${id}/requisition-ai`,form,{
  headers:{'Content-Type':undefined},timeout:190000,signal,
 })).data.data;
}

export async function extractRequisitionFallback(id,file,{templateOnly=false}={}){
 try {
  const hosted=import.meta.env.PROD||import.meta.env.VITE_API_MODE!=='local';
  if(templateOnly&&file.size>4*1024*1024)return null;
  if(hosted&&file.size>4*1024*1024){
   const stage=(await axiosClient.post(`${base}/${id}/requisition-extraction-upload`,{size:file.size,filename:file.name})).data.data;
   const uploaded=await fetch(stage.uploadUrl,{method:'PUT',headers:{'Content-Type':stage.contentType},body:file});
   if(!uploaded.ok)throw Error(`Private document staging failed (${uploaded.status})`);
   return (await axiosClient.post(`${base}/${id}/requisition-extract-staged`,{key:stage.key},{timeout:115000})).data.data;
  }
  return (await axiosClient.post(`${base}/${id}/requisition-fallback`,file,{params:templateOnly?{templateOnly:'1'}:undefined,headers:{'Content-Type':file.type||'application/octet-stream','X-Procurement-Source-Type':file.name.split('.').pop().toLowerCase()},timeout:115000})).data.data;
 } catch(error) {
  if(error.response?.status===404) throw new Error('This server does not yet support requisition fallback. Verify the source and add the items manually.',{cause:error});
  throw error;
 }
}
