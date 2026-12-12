import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'

const profile = 'C:/Users/26965/.dsh/profiles/desktop'
const pkgPath = profile + '/package.json'
const linkPath = 'C:/Users/26965/Documents/deepseek-harness/default-workspace/session-plugin-picker'
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const backup = pkgPath + '.bak-session-plugin-picker'
if (!existsSync(backup)) copyFileSync(pkgPath, backup)
pkg.dependencies = pkg.dependencies ?? {}
pkg.dependencies['dsh-session-plugin-picker'] = 'link:' + linkPath
pkg.dsh = pkg.dsh ?? {}
pkg.dsh.profile = pkg.dsh.profile ?? {}
const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []
if (!bundles.includes('dsh-session-plugin-picker')) bundles.push('dsh-session-plugin-picker')
pkg.dsh.profile.bundles = bundles
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
console.log('WIRED deps=' + Object.keys(pkg.dependencies).length + ' bundles=' + bundles.length + ' last=' + bundles[bundles.length - 1])
