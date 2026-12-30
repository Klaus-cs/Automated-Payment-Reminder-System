import {z} from 'zod'
import {type Point,type Snapshot,type Status,day,MIN} from './model'

const text=z.string().trim().min(1).max(120)
const row=z.object({area_id:text,area_name:text,store_id:text,store_name:text,point_id:text,point_name:text,status:z.enum(['uploaded','missing','dropped','long_missing'])})
const schema=z.object({month:z.string(),source_updated_at:z.iso.datetime({offset:true}),points:z.array(row).min(1).max(100000)})
export function normalize(input:unknown,now:number):Snapshot{
 const doc=schema.parse(input),source=Date.parse(doc.source_updated_at)
 if(doc.month!==day(now).slice(0,7)||source>now||day(source).slice(0,7)!==doc.month)throw Error('数据月份或源时间异常')
 const regions=new Map<string,string>(),shops=new Map<string,string>(),ids=new Set<string>()
 const points:Point[]=doc.points.map(p=>{
  const id=JSON.stringify([p.area_id,p.store_id,p.point_id]),shop=JSON.stringify([p.area_id,p.store_id])
  if(ids.has(id)||regions.has(p.area_id)&&regions.get(p.area_id)!==p.area_name||shops.has(shop)&&shops.get(shop)!==p.store_name)throw Error('点位重复或区域门店映射冲突')
  ids.add(id);regions.set(p.area_id,p.area_name);shops.set(shop,p.store_name)
  return {id,name:p.point_name,area:p.area_id,store:p.store_id,shop:p.store_name,status:p.status}
 })
 return {month:doc.month,source,synced:now,points,areas:Array.from(regions,([id,name])=>({id,name}))}
}
export async function readSource(url:string,authorization?:string){
 const endpoint=new URL(url)
 endpoint.searchParams.set('month',day(Date.now()).slice(0,7))
 const r=await fetch(endpoint,{method:'GET',signal:AbortSignal.timeout(12000),redirect:'error',headers:authorization?{Authorization:authorization}:{}})
 if(!r.ok||!r.body)throw Error('读取失败')
 const reader=r.body.getReader(),decoder=new TextDecoder()
 let buf='',size=0
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  if((size+=value.length)>16*1024*1024){await reader.cancel();throw Error('响应过大')}
  buf+=decoder.decode(value,{stream:true})
 }
 return normalize(JSON.parse(buf+decoder.decode()),Date.now())
}
export function demo(now:number):Snapshot{
 const points:Point[]=[],areas=['华北区域','江苏区域','粤东区域','浙江区域'].map((name,i)=>({name,id:'r'+i}))
 const counts=[[54,6,4,2],[49,2,5,1],[40,0,0,1],[34,2,2,2]]
 for (const [i,area] of areas.entries()){
 let index=0
 for (const [s,n] of counts[i].entries()) for(let j=0;j<n;j++){
 const k=index++,store=k%[12,10,8,9][i]
 points.push({id:area.id+'-'+k,area:area.id,store:String(store),shop:['北辰','南苑','中心','西湖'][i]+String(store+1).padStart(2,'0')+'店',name:['主入口','北侧棚区','南侧棚区','卸货区','后场','外立面'][Math.floor(k/[12,10,8,9][i])],status:(['uploaded','dropped','missing','long_missing'] as Status[])[s]})
 }}
 return {areas,points,source:Math.floor(now/(60*MIN))*60*MIN,synced:now,month:day(now).slice(0,7)}
}
export function emptySnapshot(now:number):Snapshot{return {month:day(now).slice(0,7),source:0,synced:0,areas:[],points:[]}}
