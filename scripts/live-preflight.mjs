const required=[['FEISHU_MODE',v=>v==='live'],['FEISHU_APP_ID',v=>/^cli_[A-Za-z0-9_-]+$/.test(v)],['FEISHU_APP_SECRET',v=>v.length>=8],['SOURCE_URL',v=>/^https?:\/\//.test(v)]]
const missing=required.filter(([name,check])=>!check(process.env[name]??'')).map(([name])=>name)
if(missing.length){console.error('LIVE_PREFLIGHT_FAIL missing or invalid: '+missing.join(', '));process.exit(2)}
console.log('LIVE_PREFLIGHT_PASS')
console.log('mode=live')
console.log('feishuAppId=present')
console.log(`feishuTenantKey=${process.env.FEISHU_TENANT_KEY?'present':'will be filled by OAuth'}`)
console.log('sourceUrl=present')
