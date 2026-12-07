import {dayText,Doctor,DoctorVisit,VisitResult} from "./model";
import {printDocument} from "./print-rx";
const escape=(s:string)=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export function printPrescription(visit:DoctorVisit,doctor:Doctor,result:VisitResult){
  const rows=result.items?.map((m,i)=>`<tr><td>${i+1}</td><td><strong>${escape(m.name)}</strong> ${escape(m.strength)}</td><td>${m.quantity} ${escape(m.unit)}</td><td>${m.dose} ${escape(m.unit)}/lần · ${m.frequency} lần/ngày${m.note?"<br>"+escape(m.note):""}</td></tr>`).join("");
  return printDocument(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Đơn thuốc · ${escape(visit.patientName)}</title><style>
  @page{size:A4;margin:18mm}*{box-sizing:border-box}body{max-width:760px;margin:24px auto;font:15px/1.55 Arial,sans-serif;color:#17332e}header{border-bottom:2px solid #11695e;padding-bottom:12px}
  h1{font-size:30px;margin:26px 0 12px}p{margin:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}table{margin:22px 0;width:100%;border-collapse:collapse}td,th{text-align:left;border-bottom:1px solid #cddbd7;padding:10px 6px;vertical-align:top;overflow-wrap:anywhere}tr{break-inside:avoid}footer{margin-top:24px}
  </style></head><body><header><strong>MedCare</strong><br>${escape(doctor.clinic)}</header><h1>Đơn thuốc</h1>
  <p>Người khám: <strong>${escape(visit.patientName)}</strong></p><p>Buổi khám: ${escape(dayText(visit.date,true))} · ${escape(visit.time)}</p>
  <p>Kết quả khám: ${escape(result.summary)}</p>
  ${rows?`<table><thead><tr><th>STT</th><th>Thuốc</th><th>Số lượng</th><th>Cách dùng</th></tr></thead><tbody>${rows}</tbody></table>`:`<p>${escape(result.prescription)}</p>`}
  <footer>Bác sĩ kê đơn: <strong>${escape(doctor.title)}. ${escape(doctor.name)}</strong></footer></body></html>`);
}

