import { calculate, statuses, today } from './core.js';
import { estimateTotals } from './estimate-core.js';

const sampleLogo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGYktHRAD/AP8A/6C9p5MAAAAHdElNRQfqDAEPKAa5JVSCAAADXElEQVR42u2bz0sUYRjHvzMugbtQTn9BEgVCeGk9pR4UkqQWPHRyPNt2qSA8ZHvaXEICt0tjZ8dTkGDiUmAH2Q7FelEharO6BJ2aTVC8uHaYmW122dF53/nxrDP7uc0w7/s+z/d93pnnfZlHAANSWj4LIAlgGMAggCsAulj68IEKgG0A6wDWAJQ0Rd112lhw6PhVAFkAN4iddUoBQEZT1A1XAkhp+QKABQD91B5xUgQwoSnqT2YBpLQ8DkCl9sAjZE1RFx0JIKVlAJgB8Ijaao/JAZjWlPo5FZs8GEbnYfg003izw3phhP0ctaU+MtDZ1/vtoLS5Zd6oLQHjhfeD2sKA6DZfjNYlsEBtVYDUfBWA2ne+RG1VwCQ1Rd0wIyBLbQ0BWQAQjPT2r5uepHgCO8/mA/fg4sM70Pb33HRxToSe27ticmgkcOc9GjcpQt/YcCPFE5gaHSMRYGp0DFI84aaL4Rj0XR03jbMwu7qE4tfPvjndf7mnTvDJoRE8XXnN292gIKVlDZxb2mZr34N1GeSYFZHXeaD57PvpPABo+3uYXV061g4GukTels3W/sv3b3113m4cN+8CbgEoZt/EyyjgEoBy9u3G440CLgEoZ9/EqyhgFqAVZt9uXJ4oYBagFWbfxIsoEKS0fMTS4M+L1t81n7874fhZ5ggYn2/tAyNW+5gjAAA6RBH3rt/E49Rtan9rPFl+hefvVnBYrTK1i/EMdlit4uNOue5eKp/DEbOU7njz4P/Z7afvZWbnuQWw40PZv01QI9cu9XjSD3cmGBbaAlAbQE1bAGoDqPH0K2CHm+wxlc/5esQW+QiIvACBLAErt+ZyJz5jzfBCJwBwfMboVYbnlMgvgbYA1AZQ0xaA2gBq2gJQG0BN5AXwLBFavu8se2PN8pz2y0vkI0CE/r89M0EegPpIJQa92IDrd3gnG5ug+PL7F0+z7Rj0SgsuAUIQBesi9DKTqLImInq/yFopiUaBUYHaEgIKmqLump/BDLU1BGQAIw8wqquK1BYFSNGsKLMmQs7/Kjj91HytCWBUUMjUlgWAbC2jq6sZOihtbnX29Z4BMEBtpU/kNEXNW2802wtMQy8xCxs5w7c6Il84absbNBp043R/HYrQK8QW7R5oF0+z9BrG8vl/TBYgr7YtyboAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTItMDFUMTU6NDA6MDYrMDA6MDCS/4SJAAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTEyLTAxVDE1OjQwOjA2KzAwOjAw46I8NQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMi0wMVQxNTo0MDowNiswMDowMLS3HeoAAAAASUVORK5CYII=';

export function seedDemo() {
  const profiles=[
    {id:1,name:'Shubham Print Studio',gstin:'27ABCDE1234F1Z5',address:'24 Market Road, Pune, Maharashtra',state:'Maharashtra',state_code:'27',phone:'919876543210',email:'',bank:'Sample Bank · A/C 00001234',upi:'',logo:sampleLogo,prefix:'G1',terms:'Payment due on delivery.'},
    {id:2,name:'Shubham Paper Works',gstin:'24ABCDE1234F1Z8',address:'16 Station Road, Surat, Gujarat',state:'Gujarat',state_code:'24',phone:'',email:'',bank:'Sample Bank · A/C 00005678',upi:'',logo:sampleLogo,prefix:'G2',terms:''},
  ];
  const names=[['Ananya Sharma','Wedding invitation cards',1],['Patel & Co.','Company letterheads',2],['Rohan Mehta','Product brochures',1],['City Public School','Student ID cards',null],['Kavya Enterprises','Business cards',2],['Studio North','Catalogue printing',1],['Green Leaf Café','Menu cards',null],['Mira Designs','Thank-you tags',2],['Modern Spaces','Presentation folders',1],['Neha Joshi','Custom stickers',null],['Aarav Shah','Event posters',2],['Bharat Traders','Receipt books',1]];
  const customers=names.map(([name],i)=>({id:'c'+i,name,phone:'',address:'',gstin:''}));
  const counts={};
  const year=today().slice(0,4);
  const items=[];
  const orders=names.map(([name,job,id],i)=>{
    const lane=id?'G'+id:'NGST';
    counts[lane]=(counts[lane]||0)+1;
    const seller=profiles.find(p=>p.id===id)||{name:'Shopdesk'};
    const row={id:'demo-'+i,number:'SP-'+lane+'-'+year+'-'+String(counts[lane]).padStart(3,'0'),profile_id:id,customer_id:customers[i].id,customer:customers[i],order_date:today(),delivery_date:null,status:statuses[[0,4,2,6,1,7,3,5,0,4,2,7][i]],pricing:'exclusive',supply:seller.state_code||'',tax_rule:'standard',discount_type:'fixed',discount_value:0,revision:1,seller};
    const item={order_id:row.id,position:1,job,specs:'',quantity:100,unit:'pcs',price:[45,18,36,22,16,65,12,10,35,9,24,28][i],amount:0,rate:id?12:0,hsn:''};
    const totals=calculate({...row,type:id?'GST':'Non-GST',items:[item]},profiles);
    items.push({...item,...totals.items[0]});
    const {items: breakdown,...summary}=totals;
    return {...row,...summary};
  });
  const banner={id:'demo-banner',kind:'item',name:'Flex Banner',description:'6 × 3 ft, eyelets included',quantity:2,unit:'pcs',price:450,rate:18};
  const estimateShop={id:1,name:'Aone Prints',address:'Sample business address',logo:sampleLogo};
  const estimated=['1','2','non'].map(scope=>{
    const profile=profiles.find(p=>String(p.id)===scope);
    const seller=profile||estimateShop;
    const estimate={id:'demo-estimate-'+scope,number:'EST-'+(profile?'G'+scope:'NGST')+'-'+year+'-001',
      profile_id:profile?.id||null,scope,customer:customers[0],seller,estimate_date:today(),valid_until:today(),
      pricing:'exclusive',discount_type:'fixed',discount_value:0,rounding:'none',supply:profile?.state_code||'',terms:'Sample estimate',lines:[banner]};
    const {items:calculated,...totals}=estimateTotals(estimate,profile);
    return {...estimate,totals,lines:[{...banner,rate:profile?banner.rate:0,...calculated[0]}]};
  });
  return {profiles,customers,orders,items,estimates:estimated,estimate_shop:[estimateShop],estimate_catalog:[banner],saved_products:[{id:'sample-product-banner',job:banner.name,specs:banner.description,unit:banner.unit,price:banner.price}],estimate_enquiries:[],invoices:[],payments:[
    {id:'p1',order_id:'demo-0',date:today(),amount:1500,mode:'Online',reference:'',notes:''},
    {id:'p2',order_id:'demo-3',date:today(),amount:2200,mode:'Cash',reference:'',notes:''},
  ],entries:[{id:'e1',scope:'common',date:today(),direction:'debit',amount:480,mode:'Cash',details:'Shop supplies'}],audit:[]};
}
