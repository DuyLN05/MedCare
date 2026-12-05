import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,ReactNode} from "react";
import {AppState} from "react-native";
import {doctors as defaults,Doctor} from "./model";
import {useApi} from "./api";

export type Profile = Pick<Doctor,"id"|"name"|"title"|"years"|"bio"|"version">;
type RatingTotal = {id:string;count:number;total:number};
type Directory = {
  doctors:Doctor[];
  listedDoctors:Doctor[];
  getDoctor:(id:string)=>Doctor;
  refresh:()=>Promise<void>;
  update:(profile:Profile)=>void;
};
const Context = createContext<Directory | null>(null);
export function useDirectory() {
  const directory = useContext(Context);
  if (!directory) throw new Error("Thiếu danh mục bác sĩ.");
  return directory;
}
export function DirectoryProvider({children}:{children:ReactNode}) {
  const api = useApi();
  const [profiles,setProfiles] = useState<Record<string,Profile>>({});
  const [ratings,setRatings] = useState<Record<string,RatingTotal>>({});
  const revision = useRef(0);
  const refresh = useCallback(async()=>{
    const current = ++revision.current;
    const [rows,totals] = await Promise.all([api<Profile[]>("doctor-profiles"),api<RatingTotal[]>("doctor-ratings")]);
    if (current === revision.current) {
      setProfiles(Object.fromEntries(rows.map(p=>[p.id,p])));
      setRatings(Object.fromEntries(totals.map(r=>[r.id,r])));
    }
  },[api]);
  useEffect(()=>{
    const reload = ()=>{void refresh().catch(()=>{});};
    reload();
    const subscription = AppState.addEventListener("change",s=>{if(s==="active") reload();});
    return ()=>{revision.current++;subscription.remove();};
  },[refresh]);
  const update = useCallback((p:Profile)=>{
    revision.current++;
    setProfiles(old=>({...old,[p.id]:p}));
  },[]);
  const value = useMemo(()=>{
    const doctors = defaults.map(d=>{
      const profile = profiles[d.id] ? {...d,...profiles[d.id]} : d;
      const rating = ratings[d.id];
      if (!rating) return profile;
      const reviews = d.reviews + rating.count;
      return {...profile,reviews,rating:Math.round((d.rating*d.reviews+rating.total)*10/reviews)/10};
    });
    const byId = new Map(doctors.map(d=>[d.id,d]));
    const specialties = new Set<string>();
    const listedDoctors = doctors.filter(d=>{
      if (specialties.has(d.specialty)) return false;
      specialties.add(d.specialty);
      return true;
    });
    return {doctors,listedDoctors,getDoctor:(id:string)=>byId.get(id)!,refresh,update};
  },[profiles,ratings,refresh,update]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
