// Store status and optional internal build assignment. Credentials stay on the runner.
import { readFileSync } from 'node:fs'
import { createPrivateKey, sign } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'

const phase = process.argv[2]
assert.ok(['before','after','access'].includes(phase))
const { ASC_KEY_ID, ASC_ISSUER_ID, BUNDLE_ID, KEY_FILE } = process.env
assert.equal(BUNDLE_ID, 'io.trainoracle.app')
const raw = phase==='access' ? process.env.ASC_KEY_P8_BASE64.trim() : null
const key = createPrivateKey(raw===null ? readFileSync(KEY_FILE) : raw.startsWith('-----BEGIN') ? raw : Buffer.from(raw,'base64'))
delete process.env.ASC_KEY_P8_BASE64
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
function authorization() {
  const now = Math.floor(Date.now() / 1000)
  const header = encode({alg:'ES256',kid:ASC_KEY_ID,typ:'JWT'})
  const claims = encode({iss:ASC_ISSUER_ID,iat:now-10,exp:now+300,aud:'appstoreconnect-v1'})
  const payload = header + '.' + claims
  const signature = sign('sha256',Buffer.from(payload),{key,dsaEncoding:'ieee-p1363'}).toString('base64url')
  return 'Bearer '+payload+'.'+signature
}
async function list(path, query) {
  const r = await fetch('https://api.appstoreconnect.apple.com/v1/'+path+'?'+new URLSearchParams(query),{
    redirect:'error',signal:AbortSignal.timeout(25000),
    headers:{Authorization:authorization()},
  })
  if (!r.ok) throw Error('App Store Connect '+path.split('/').at(-1)+' HTTP '+r.status)
  return r.json()
}

const { data: apps } = await list('apps',{'filter[bundleId]':BUNDLE_ID,limit:'2'})
if (apps.length!==1 || apps[0].attributes.bundleId!==BUNDLE_ID) throw Error('Expected one TrainOracle app')
if (phase==='access') {
  // Do not request names, email addresses or tester profiles.
  const groupPage = await list('apps/'+apps[0].id+'/betaGroups',{limit:'100'})
  if (groupPage.links?.next) throw Error('Incomplete group inventory')
  const groups = []
  for (const group of groupPage.data.filter(g=>g.attributes.isInternalGroup)) {
    const prefix='betaGroups/'+group.id+'/relationships/'
    const testers=await list(prefix+'betaTesters',{limit:'1'})
    const builds=await list(prefix+'builds',{limit:'100'})
    if(builds.links?.next) throw Error('Incomplete group build inventory')
    groups.push({prefix,hasTesters:testers.data.length>0, all:group.attributes.hasAccessToAllBuilds, ids:builds.data.map(b=>b.id)})
  }
  const versions = new Map()
  for (const number of ['3','4']) {
    const {data,included=[]}=await list('builds',{'filter[app]':apps[0].id,'filter[version]':number,include:'preReleaseVersion,buildBetaDetail',limit:'100'})
    const build=data.find(b=>included.some(v=>v.type==='preReleaseVersions'&&v.id===b.relationships.preReleaseVersion.data?.id&&v.attributes.platform==='IOS'&&v.attributes.version==='1.0.0'))
    if (!build) { console.log('Build absent',number);continue }
    const detail=included.find(d=>d.type==='buildBetaDetails'&&d.id===build.relationships.buildBetaDetail?.data?.id)
    const assigned=groups.filter(g=>g.ids.includes(build.id))
    const individual=await list('builds/'+build.id+'/relationships/individualTesters',{limit:'1'})
    versions.set(number,{build,state:detail?.attributes.internalBuildState})
    console.log('TestFlight availability',JSON.stringify({number,state:detail?.attributes.internalBuildState,expired:build.attributes.expired,
      internalGroups:groups.length,automaticGroups:groups.filter(g=>g.all&&g.hasTesters).length,
      assignedGroups:assigned.length,assignedWithTesters:assigned.filter(g=>g.hasTesters).length,individual:individual.data.length>0}))
  }
  if (process.env.ASSIGN_HEALTH_4==='true') {
    const prev=versions.get('3'), next=versions.get('4')
    assert.ok(prev && next && groups.length===1 && groups[0].hasTesters && !groups[0].all)
    const group=groups[0]
    assert.ok(group.ids.includes(prev.build.id) && prev.state==='IN_BETA_TESTING')
    assert.equal(next.build.attributes.version,'4')
    assert.equal(next.build.attributes.expired,false)
    assert.equal(next.build.attributes.processingState,'VALID')
    const route=group.prefix+'builds'
    if (!group.ids.includes(next.build.id)) {
      assert.equal(next.state,'READY_FOR_BETA_TESTING')
      const posted=await fetch('https://api.appstoreconnect.apple.com/v1/'+route,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
        headers:{Authorization:authorization(),'Content-Type':'application/json'},
        body:JSON.stringify({data:[{type:'builds',id:next.build.id}]}),
      })
      if (!posted.ok) throw Error('Internal assignment HTTP '+posted.status)
    }
    for(let i=0;i<6;i++) {
      const membership=await list(route,{limit:'100'})
      const detail=await list('builds/'+next.build.id+'/buildBetaDetail',{})
      if(membership.data.some(b=>b.id===next.build.id) && membership.data.some(b=>b.id===prev.build.id)
        && detail.data.attributes.internalBuildState==='IN_BETA_TESTING') {
        console.log('Internal group still has 3 and now has 4: IN_BETA_TESTING')
        process.exit(0)
      }
      await wait(5000)
    }
    throw Error('Internal availability not yet confirmed')
  }
  process.exit(0)
}
if(phase==='before') {
  const certs=await list('certificates',{'filter[certificateType]':'DISTRIBUTION',limit:'100'})
  console.log('Unexpired distribution certificates:',certs.data.filter(c=>Date.parse(c.attributes.expirationDate)>Date.now()).length)
}
for (let i=0;i<30;i++) {
  const {data,included=[]}=await list('builds',{'filter[app]':apps[0].id,'filter[version]':'4',include:'preReleaseVersion,buildBetaDetail',limit:'100'})
  const match=data.find(b=>included.some(v=>v.type==='preReleaseVersions'&&v.id===b.relationships.preReleaseVersion.data?.id&&v.attributes.platform==='IOS'&&v.attributes.version==='1.0.0'))
  if (match) {
    const detail=included.find(d=>d.type==='buildBetaDetails'&&d.id===match.relationships.buildBetaDetail?.data?.id)
    console.log('TrainOracle iOS 1.0.0 (4)',match.attributes.processingState, detail?.attributes.internalBuildState ?? 'beta status unavailable')
    if(phase==='before') throw Error('Build number already present. Upload stopped.')
    if(match.attributes.processingState==='VALID') process.exit(0)
    if(match.attributes.processingState!=='PROCESSING') throw Error('Upload is not valid')
  }
  if(phase==='before') process.exit(0)
  await wait(20000)
}
throw Error('Processing not confirmed within ten minutes')
