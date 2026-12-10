import test from 'node:test'
import assert from 'node:assert/strict'
import { recoverySessionMetadata } from '../src/lib/recovery.ts'

const now=Date.parse('2026-12-10T04:00:00Z')
const id='10000000-0000-4000-8000-000000000001'
const token=claims=>'e30.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture'

test('initial and restored recovery sessions use a recent email-authentication proof, not an ordinary password session',()=>{
 for(const method of ['otp','recovery'])assert.deepEqual(recoverySessionMetadata(token({session_id:id,amr:[{method,timestamp:now/1000}]}),now),{id,freshEmailAuth:true})
 assert.equal(recoverySessionMetadata(token({session_id:id,amr:[{method:'password',timestamp:now/1000}]}),now).freshEmailAuth,false)
 assert.equal(recoverySessionMetadata(token({session_id:id,amr:[{method:'otp',timestamp:now/1000-901}]}),now).freshEmailAuth,false)
 assert.equal(recoverySessionMetadata(token({session_id:id,amr:[{method:'otp',timestamp:now/1000+31}]}),now).freshEmailAuth,false)
})

test('invalid claims cannot route a recovery session into the ready state',()=>{
 for(const value of ['bad-token',token({}),token({session_id:'invalid',amr:[{method:'otp',timestamp:now/1000}]}),token({session_id:id,amr:[null,{},'otp',{method:'otp',timestamp:'now'}]})])assert.equal(recoverySessionMetadata(value,now).freshEmailAuth,false)
})
