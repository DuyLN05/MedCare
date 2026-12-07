import {printAsync} from "expo-print";
export async function printDocument(html:string){await printAsync({html})}

