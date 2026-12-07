const catalog=require("../shared/prescribing.json");
const medicines=new Map(catalog.medicines.map(m=>[m.id,m]));

function prescription(body){
  if(!Array.isArray(body?.items) || body.items.length>catalog.medicines.length)return null;
  const items=[],seen=new Set();
  for(const line of body.items){
    const medicine=medicines.get(line?.id);
    if(!medicine || seen.has(line.id) || !Number.isInteger(line.quantity) || line.quantity<1 || line.quantity>999 ||
      !catalog.doses.includes(line.dose) || !catalog.frequencies.includes(line.frequency) ||
      typeof line.note!=="string" || line.note.length>200)return null;
    seen.add(line.id);
    items.push({...medicine,quantity:line.quantity,dose:line.dose,frequency:line.frequency,note:line.note.trim()});
  }
  const text=items.map((m,i)=>`${i+1}. ${m.name} ${m.strength} — ${m.quantity} ${m.unit}\n${m.dose} ${m.unit}/lần · ${m.frequency} lần/ngày${m.note?" · "+m.note:""}`).join("\n\n");
  return {items,text};
}
module.exports={prescription};
