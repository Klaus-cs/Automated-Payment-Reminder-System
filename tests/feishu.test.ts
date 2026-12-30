import {describe,it,expect} from 'vitest'
import {Feishu} from '../src/core/feishu'

describe('Feishu group reminder delivery',()=>{
 it('posts a generic notice to chat_id with open_id mentions',async()=>{
  const feishu=new Feishu({mode:'live',appId:'cli_test',appSecret:'secret'},async()=>{},async()=>undefined)
  let payload:any
  ;(feishu as any).client={im:{v1:{message:{create:async(input:any)=>{payload=input;return {data:{message_id:'om_group_1'}}}}}}}
  const id=await feishu.sendGroupNotice('oc_test',[{id:'ou_abc',name:'张三'},{id:'ou_def',name:'李四'}],'batch-1')
  expect(id).toBe('om_group_1')
  expect(payload.params).toEqual({receive_id_type:'chat_id'})
  expect(payload.data.receive_id).toBe('oc_test')
  expect(payload.data.msg_type).toBe('post')
  const post=JSON.parse(payload.data.content)
  const elements=post.zh_cn.content[0]
  expect(elements.filter((x:any)=>x.tag==='at').map((x:any)=>x.user_id)).toEqual(['ou_abc','ou_def'])
  expect(elements.map((x:any)=>x.text).filter(Boolean).join('')).toContain('群内不展示业务明细')
 })
})
