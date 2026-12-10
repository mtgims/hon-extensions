// Prints the README's extension table from the built extensions: deno run --allow-read tool/readme_table.js
const langs = { en: 'English', es: 'Spanish', ja: 'Japanese', zh: 'Chinese' };
const rows = [];
for (const f of [...Deno.readDirSync('site')].map((e) => e.name).filter((n) => n.endsWith('.js')).sort()) {
  const code = Deno.readTextFileSync('site/' + f);
  const m = new Function('host', code + '\nreturn extension.manifest;')({ settings: {}, cache: {}, storage: {} });
  const l = m.languages || [];
  const shown = l.length > 3 ? l.length + ' languages' : l.length ? l.map((x) => langs[x] || x).join(', ') : 'many';
  rows.push([m.name, shown, m.site ? new URL(m.site).host.replace(/^www\./, '') : '']);
}
rows.sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }));
console.log(rows.length + ' extensions.\n\n<details>\n<summary>All extensions</summary>\n\n| Extension | Languages | Site |\n| --- | --- | --- |');
for (const r of rows) console.log('| ' + r.join(' | ') + ' |');
console.log('\n</details>');
