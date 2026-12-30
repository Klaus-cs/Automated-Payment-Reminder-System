import http from 'node:http'

const port=Number(process.env.LOCAL_SOURCE_PORT||18765)
const source=()=>{
 const now=new Date(),month=now.toISOString().slice(0,7)
 return {month,source_updated_at:now.toISOString(),points:[
  {area_id:'local-r1',area_name:'本地测试区域',store_id:'local-s1',store_name:'本地测试门店',point_id:'local-p1',point_name:'主入口',status:'uploaded'},
  {area_id:'local-r1',area_name:'本地测试区域',store_id:'local-s1',store_name:'本地测试门店',point_id:'local-p2',point_name:'收银区',status:'missing'},
  {area_id:'local-r1',area_name:'本地测试区域',store_id:'local-s2',store_name:'本地二号门店',point_id:'local-p3',point_name:'外立面',status:'dropped'}
 ]}
}
const server=http.createServer((req,res)=>{
 if(req.method!=='GET'){res.writeHead(405);res.end();return}
 const body=JSON.stringify(source())
 res.writeHead(200,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'})
 res.end(body)
})
server.listen(port,'127.0.0.1',()=>console.log(`LOCAL_SOURCE_READY http://127.0.0.1:${port}/source`))
process.on('SIGINT',()=>server.close(()=>process.exit(0)))
