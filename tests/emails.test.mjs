import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
test('all eight auth/security templates preserve provider tokens and use no invented sender or user-supplied HTML',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../emails/templates.json',import.meta.url),'utf8'))
 assert.equal(manifest.templates.length,8)
 for(const template of manifest.templates) {
  const html=await readFile(new URL('../'+template.path,import.meta.url),'utf8')
  assert.match(html,/DigiStamp/);assert.match(html,/#622B14/)
  assert.doesNotMatch(html,/<script|\{\{\s*\.Data|\{\{\s*\.(NewEmail|Email)\s*\}\}|noreply@|no-reply@/i)
  if(['confirmation','invite','magic_link','recovery','email_change'].includes(template.key))assert.match(html,/href="\{\{ \.ConfirmationURL \}\}"/)
  if(template.key==='reauthentication')assert.match(html,/\{\{ \.Token \}\}/)
 }
})
