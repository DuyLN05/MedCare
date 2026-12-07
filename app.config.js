module.exports=({config})=>{
  if(process.env.MEDCARE_APK_VARIANT!=="demo")return config;
  const api=process.env.MEDCARE_DEMO_API_URL || "https://medcare-api-production-35bb4122.up.railway.app";
  const url=new URL(api);
  const host=url.hostname.toLowerCase();
  if(url.protocol!=="https:" || host==="localhost" || host.endsWith(".localhost") || host.startsWith("127.") || host==="[::1]" || url.origin!==api)
    throw Error("Cần địa chỉ HTTPS của máy chủ MedCare dùng trên điện thoại.");
  return {...config,name:"MedCare Demo",scheme:"medcare-demo",version:"1.0.5",
    android:{...config.android,package:"vn.medcare.student.demo",versionCode:6},updates:{enabled:false},
    extra:{...config.extra,demoApiOrigin:api}};
};
