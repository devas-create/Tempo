import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const docsDir = resolve(root, 'docs')
const indexPath = resolve(docsDir, 'README.md')
const index = readFileSync(indexPath, 'utf8')
const links = [...index.matchAll(/\[[^\]]+\]\(([^)]+\.md)\)/g)].map((match) => match[1])
const linkedFiles = new Set(links.map((link) => basename(link)))
const documents = readdirSync(docsDir).filter((file) => file.endsWith('.md') && file !== 'README.md')

assert.ok(links.length > 0, 'l’index des documentation doit contenir des liens')
for (const link of links) {
  assert.ok(existsSync(resolve(docsDir, link)), `lien de documentation cassé : ${link}`)
}
for (const document of documents) {
  assert.ok(linkedFiles.has(document), `document absent de l’index : ${document}`)
}
assert.ok(readFileSync(resolve(root, 'README.md'), 'utf8').includes('docs/README.md'), 'le README doit renvoyer vers l’index')

console.log(`docs index: ${documents.length} documents indexés, liens valides`)
