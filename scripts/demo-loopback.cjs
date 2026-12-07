const {withAndroidManifest,withDangerousMod}=require("expo/config-plugins");
const fs=require("node:fs/promises"),path=require("node:path");

// Only the demo variant needs HTTP for the adb reverse loopback connection.
module.exports=function demoLoopback(config){
  config=withAndroidManifest(config,mod=>{
    mod.modResults.manifest.application[0].$["android:networkSecurityConfig"]="@xml/medcare_demo_network";
    return mod;
  });
  return withDangerousMod(config,["android",async mod=>{
    const dir=path.join(mod.modRequest.platformProjectRoot,"app/src/main/res/xml");
    await fs.mkdir(dir,{recursive:true});
    await fs.writeFile(path.join(dir,"medcare_demo_network.xml"),`<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false"/>
  <domain-config cleartextTrafficPermitted="true"><domain>127.0.0.1</domain></domain-config>
</network-security-config>
`);
    return mod;
  }]);
};
