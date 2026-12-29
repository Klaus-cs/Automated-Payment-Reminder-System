declare global {interface Window {photodesk:{state:()=>Promise<any>,command:(c:unknown)=>Promise<any>,open:(url:string)=>Promise<void>}}}export {}
