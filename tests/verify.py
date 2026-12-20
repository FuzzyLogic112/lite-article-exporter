from pathlib import Path as P
from zipfile import ZipFile
from PIL import Image
import fitz,json,re
for path in P('packages').glob('*.zip'):
 z=ZipFile(path)
 assert not z.testzip()
 assert all(z.read(f.relative_to('dist').as_posix())==f.read_bytes() for f in P('dist').rglob('*') if f.is_file())
 assert z.read('LICENSE.txt')==P('LICENSE').read_bytes()
 m=json.loads(z.read('manifest.json'))
 assert set(m['permissions'])==set('activeTab scripting contextMenus downloads storage'.split()) and 'host_permissions' not in m
 print(path,len(z.namelist()))
for f in P('store').glob('*.png'):
 print(f,Image.open(f).size)
for name in ['chrome','msedge']:
 p=P('packages')/name
 d=fitz.open(p/'sample.pdf')
 assert '森林与河流' in d[0].get_text() and d[0].get_images()
 assert all(c[1]!=0 for s in d[0].get_texttrace() for c in s['chars'])
 doc=ZipFile(p/'sample.docx').read('word/document.xml').decode()
 assert all(x in doc for x in ['微软雅黑','w:line="360"','w:val="24"','Heading2','w:drawing'])
 assert (p/'sample.selected.txt').read_text(encoding='utf8')=='沿着林间小径'
 print(name,'ok')
z=ZipFile('packages/msedge/sample.live.docx')
print(z.read('word/document.xml').count(b'<w:drawing>'))
for f in z.namelist():
 if f.endswith('.png'):Image.open(z.open(f)).load()
s=P('packages/chrome/sample.live.md').read_text(encoding='utf8')
print(s.count(chr(96)*3)//2,len(re.findall(r'^\|.*---',s,re.M)),s[:100])
