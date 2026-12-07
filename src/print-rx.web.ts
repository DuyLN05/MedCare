export async function printDocument(html:string){
  const page=window.open("","_blank");
  if(!page)throw new Error("Hãy cho phép cửa sổ in trong trình duyệt rồi thử lại.");
  page.opener=null;
  page.document.open();
  page.document.write(html);
  page.document.close();
  page.addEventListener("afterprint",()=>page.close(),{once:true});
  await page.document.fonts.ready;
  page.focus();
  page.print();
}

