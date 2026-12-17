/** Preserve exact same-origin browser writes. Next development can normalize the
 * loopback URL to localhost; only isolated GitHub Actions may accept 127.0.0.1
 * for the same port and exact Host. In deployed Production, only the actual
 * public domain and exact request Host can use the canonical-origin fallback.
 */
export function partyInquirySameOrigin(req:Request,env:Record<string,string|undefined>=process.env){
 const raw=req.headers.get('origin');if(!raw)return false;
 try{
  const origin=new URL(raw),target=new URL(req.url);
  if(raw!==origin.origin||!['http:','https:'].includes(origin.protocol))return false;
  if(origin.origin===target.origin)return true;
  const host=req.headers.get('host');if(host!==origin.host)return false;
  const loop=(s:string)=>s==='localhost'||s==='127.0.0.1';
  if(env.CI==='true'&&env.GITHUB_ACTIONS==='true'&&!env.VERCEL_ENV&&origin.protocol==='http:'&&target.protocol==='http:'&&loop(origin.hostname)&&loop(target.hostname)&&origin.port===target.port)return true;
  return env.VERCEL_ENV==='production'&&target.protocol==='https:'&&['https://katyvibes.com','https://www.katyvibes.com'].includes(origin.origin);
 }catch{return false;}
}
