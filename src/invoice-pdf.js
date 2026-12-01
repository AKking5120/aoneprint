import pdfMake from 'pdfmake/build/pdfmake.js';
import fonts from 'pdfmake/build/vfs_fonts.js';

pdfMake.addVirtualFileSystem(fonts);

export async function invoicePdf(paper) {
  const read = element => element?.textContent?.trim() || '';
  const lines = element => [...element.children].map(read).filter(Boolean).join('\n');
  const heading = read(paper.querySelector('.invoice-title'));
  const logo = paper.querySelector('.seller-logo');
  const image = logo ? { image: await pdfLogo(logo), fit: [90, 55], alignment: 'right' } : null;
  const bill = paper.querySelector('.bill-grid');
  const details = tableRows(bill.querySelector('dl'));
  const items = [...paper.querySelectorAll('table tr')].map((row,index) =>
    [...row.cells].map(cell => ({text:read(cell).replace(/(?<=\S)\s+(?=\S)/g,' '),bold:index===0,fillColor:index===0?'#eef3f5':undefined})));
  const foot = paper.querySelector('.invoice-foot');
  const content = [
    { columns:[{ text:lines(paper.querySelector('.invoice-head > div')), bold:true, width:'*' }, ...(image?[{stack:[image],width:90}]:[])] },
    { text:heading, bold:true, fontSize:14, alignment:'center', margin:[0,12,0,8] },
    { columns:[{text:lines(bill.firstElementChild),width:'*'},{stack:details,width:'*'}],columnGap:12,margin:[0,0,0,10] },
    { table:{headerRows:1,widths:['*',...items[0].slice(1).map(()=> 'auto')],body:items},
      fontSize:7, layout:{paddingLeft:()=>3,paddingRight:()=>3,hLineColor:()=>'#666666',vLineColor:()=>'#666666'} },
    { columns:[{text:lines(foot.firstElementChild),width:'*'},{stack:tableRows(foot.querySelector('dl')),width:'*'}],
      margin:[0,10,0,0],columnGap:12,unbreakable:true },
    { columns:[...paper.querySelector('.signatures').children].map(node=>({text:lines(node)||read(node),width:'*'})),
      margin:[0,12,0,0],columnGap:12,unbreakable:true },
  ];
  return pdfMake.createPdf({pageSize:'A4',pageMargins:[30,30,30,32],content,defaultStyle:{fontSize:9},
    footer:(page,total)=>({text:page+' / '+total,alignment:'center',fontSize:8})});
}

function tableRows(list) {
  return [...list.children].map(row=>({columns:[
    {text:row.firstElementChild.textContent,width:'*'},
    {text:row.lastElementChild.textContent,width:'auto',alignment:'right'},
  ],columnGap:6,margin:[0,0,0,3]}));
}

async function pdfLogo(logo) {
  const source = logo.getAttribute('src');
  if (/^data:image\/(png|jpeg);base64,/i.test(source)) return source;
  await logo.decode();
  const canvas = logo.ownerDocument.createElement('canvas');
  canvas.width = Math.min(400, logo.naturalWidth);
  canvas.height = Math.max(1, Math.round(logo.naturalHeight * canvas.width / logo.naturalWidth));
  canvas.getContext('2d').drawImage(logo, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}
