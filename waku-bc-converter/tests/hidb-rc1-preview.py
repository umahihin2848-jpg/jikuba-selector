#!/usr/bin/env python3
"""Read-only preview of a downloaded, pinned RC1 GitHub ZIP. Python 3.10+."""
import argparse, functools, http.server, ipaddress, mimetypes, pathlib, socket, zipfile
from urllib.parse import unquote, urlsplit
SHA='88a777c73b8742466257437037a19e93d6461041'
ROOT='jikuba-selector-'+SHA+'/'
ENTRY='waku-bc-converter/v3.html'
class Preview(http.server.BaseHTTPRequestHandler):
    def __init__(self,*args,archive,**kwargs):
        self.archive=archive
        super().__init__(*args,**kwargs)
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        super().end_headers()
    def do_GET(self): self.serve(False)
    def do_HEAD(self): self.serve(True)
    def serve(self,head):
        path=unquote(urlsplit(self.path).path)
        if path=='/':
            data=('<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HIDB RC1 TEST ONLY</title><body style="font:18px system-ui;padding:20px"><h1>HIDB RC1｜実機検証専用</h1><p>本番とは別の保存領域です。検証データのみ使用してください。</p><p><a href="/'+ENTRY+'">検証アプリを開く</a></p><small>'+SHA+'</small></body></html>').encode();typ='text/html; charset=utf-8'
        else:
            parts=path.split('/')[1:]
            if not path.startswith('/') or not parts or any(not p or p.startswith('.') or '\\' in p or '\x00' in p for p in parts):
                self.send_error(404);return
            try:
                item=self.archive.getinfo(ROOT+'/'.join(parts))
                if item.is_dir() or (item.external_attr>>16)&0o170000==0o120000:
                    self.send_error(404);return
                data=self.archive.read(item)
            except (KeyError,RuntimeError,zipfile.BadZipFile):
                self.send_error(404);return
            typ=mimetypes.guess_type(path)[0] or 'application/octet-stream'
            if path.endswith('.js'):typ='text/javascript; charset=utf-8'
            elif typ.startswith('text/') or typ=='application/json':typ+='; charset=utf-8'
        self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(data)));self.end_headers()
        if not head:self.wfile.write(data)

def local_ip():
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
        s.connect(('192.0.2.1',9));return s.getsockname()[0]

def main():
    p=argparse.ArgumentParser(description='HIDB RC1 local read-only preview')
    p.add_argument('zip',type=pathlib.Path,help='Pinned GitHub commit ZIP, not Database Manager ZIP')
    p.add_argument('--lan',action='store_true',help='Trusted home Wi-Fi only')
    p.add_argument('--host',help='Private IPv4 address of this computer; requires --lan')
    p.add_argument('--port',type=int,default=8765);a=p.parse_args()
    if not 1024<=a.port<=65535:p.error('port 1024..65535')
    if a.host and not a.lan:p.error('--host requires --lan')
    ip=a.host or (local_ip() if a.lan else '127.0.0.1')
    addr=ipaddress.ip_address(ip)
    if a.lan and not any(addr in ipaddress.ip_network(net) for net in ('10.0.0.0/8','172.16.0.0/12','192.168.0.0/16')):p.error('private IPv4 required')
    with zipfile.ZipFile(a.zip) as z:
        if ROOT+ENTRY not in z.namelist():p.error('RC1 pinned ZIP root/entry does not match. Download the exact commit ZIP; do not rezip.')
        if len(z.namelist())!=len(set(z.namelist())):p.error('duplicate ZIP entries')
        print(f'TEST ONLY: http://{ip}:{a.port}/\nCommit: {SHA}\nCtrl+C to stop. Keep the same host/port for local persistence tests.',flush=True)
        with http.server.ThreadingHTTPServer((ip,a.port),functools.partial(Preview,archive=z)) as server:server.serve_forever()
if __name__=='__main__':
    try:main()
    except KeyboardInterrupt:pass
