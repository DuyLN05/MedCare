module.exports=({config})=>{
  if(process.env.MEDCARE_APK_VARIANT!=="demo")return config;
  const api=process.env.MEDCARE_DEMO_API_URL || "http://127.0.0.1:3002";
  if(api!=="http://127.0.0.1:3002" && new URL(api).protocol!=="https:")throw Error("Demo API requires HTTPS or adb loopback.");
  return {...config,name:"MedCare Demo",scheme:"medcare-demo",
    android:{...config.android,package:"vn.medcare.student.demo"},updates:{enabled:false},
    extra:{...config.extra,demoApiOrigin:api},plugins:[...config.plugins,"./scripts/demo-loopback.cjs"]};
};
