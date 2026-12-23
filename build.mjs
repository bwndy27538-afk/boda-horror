import fs from 'fs';
import path from 'path';
const root = path.dirname(new URL(import.meta.url).pathname);
let html = fs.readFileSync(path.join(root,'index.html'),'utf8');
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const p = path.join(root, src);
  if (!fs.existsSync(p)) { console.error('missing', src); return m; }
  const code = fs.readFileSync(p,'utf8');
  return '<script>/* ' + src + ' */\n' + code.replace(/<\/script>/g,'<\\/script>') + '\n</script>';
});
fs.mkdirSync(path.join(root,'dist'),{recursive:true});
fs.writeFileSync(path.join(root,'dist','index.html'), html);
console.log('built dist/index.html', (html.length/1024).toFixed(0)+'KB');
