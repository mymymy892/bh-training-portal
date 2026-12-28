/* Dec 28, 2026 (Ms. Orr, Haddie): the signature a person drew lives inside their signed PDF. This reads it back so the separate pages
   (release of information, family violence form) carry the real signature, not only a typed name. Used by the family portal and the Staff Dashboard. */
(function(){
/* every drawn signature in a signed PDF, in the order they appear on the page. The logo is the picture that repeats at the top of page one. */
function find(P,src,noLogo){const N=n=>P.PDFName.of(n),out=[];let logo=null;
 src.getPages().forEach((pg,pi)=>{const res=pg.node.Resources(),xo=res&&res.lookup(N("XObject"));if(!xo||!xo.keys)return;
  let txt="";const cs=pg.node.Contents(),L=!cs?[]:cs instanceof P.PDFArray?cs.asArray().map(r=>src.context.lookup(r)):[cs];
  L.forEach(s=>{try{const b=s.getUnencodedContents?s.getUnencodedContents():P.decodePDFRawStream(s).decode();for(let i=0;i<b.length;i+=8192)txt+=String.fromCharCode.apply(null,b.subarray(i,i+8192));txt+="\n"}catch(e){}});
  const re=/\/([^\s\/]+)\s+Do\b/g;let m,k=0;while((m=re.exec(txt))){const ref=xo.get(N(m[1])),im=src.context.lookup(ref);if(!im||!im.dict||String(im.dict.get(N("Subtype")))!=="/Image")continue;const id=String(ref);
   if(!noLogo&&pi===0&&k++===0){logo=id;continue}if(id===logo)continue;out.push({ref,w:im.dict.lookup(N("Width")).asNumber(),h:im.dict.lookup(N("Height")).asNumber()})}});return out}
/* put one of them on a page of another PDF, inside a box, keeping its shape */
function put(P,src,dst,page,s,x,y,maxW,maxH){const cp=P.PDFObjectCopier.for(src.context,dst.context),ref=cp.copy(s.ref),name=page.node.newXObject("Sig",ref),k=Math.min(maxW/s.w,maxH/s.h),w=s.w*k,h=s.h*k;page.pushOperators(...P.drawImage(name,{x,y,width:w,height:h,rotate:P.degrees(0),xSkew:P.degrees(0),ySkew:P.degrees(0)}))}
/* who signed which copy: each signed PDF holds the signers of that sitting, in order */
function match(signers,docs){const L=signers.slice(),out=[];docs.forEach(d=>d.sigs.forEach(s=>{const p=L.shift();if(p)out.push({name:p.name,role:p.role,at:p.at,src:d.src,sig:s})}));return out}
window.SIGX={find,put,match};
})();
