#!/usr/bin/env python3
"""
Servidor do modo online do Polytank Arena (rede local).

- Serve os arquivos do jogo (index.html, game/*.js, editor.js, match.js, net.js).
- Em /ws, um relay WebSocket: o primeiro jogador que clicar em "Hospedar partida"
  vira o host (o navegador dele roda a simulação); os outros mandam comandos ao host
  e recebem dele as "fotos" do mundo. O servidor só repassa mensagens.

Só usa a biblioteca padrão do Python.
Uso:  py server.py [porta]      (porta padrão: 8080)

Dois modos (variável de ambiente POLYTANK_MODO, definida pelos executáveis em ferramentas/):
  engine (padrão) — a pasta do projeto, com editores e saves gravados no computador;
  jogo            — o jogo publicado (pasta jogo/): só joga, não grava nada no computador.
"""
import asyncio
import base64
import hashlib
import json
import os
import socket
import struct
import sys
from collections import deque

MODE = 'jogo'   # cópia do jogo publicado (gerada por ferramentas/gerar.py)
GAME = MODE == 'jogo'
if os.environ.get('POLYTANK_RAIZ'):
    ROOT = os.path.abspath(os.environ['POLYTANK_RAIZ'])
elif getattr(sys, 'frozen', False):
    # executável (.exe): o jogo leva os arquivos dentro dele; a engine usa a pasta onde o .exe está
    ROOT = getattr(sys, '_MEIPASS', '') if GAME else os.path.dirname(os.path.abspath(sys.executable))
else:
    ROOT = os.path.dirname(os.path.abspath(__file__))
# Só estes arquivos são servidos (evita expor o resto do disco)
FILES = {
    '/': ('index.html', 'text/html; charset=utf-8'),
    '/index.html': ('index.html', 'text/html; charset=utf-8'),
    '/editor.js': ('editor.js', 'application/javascript; charset=utf-8'),
    '/net.js': ('net.js', 'application/javascript; charset=utf-8'),
    '/match.js': ('match.js', 'application/javascript; charset=utf-8'),
    '/mobile.js': ('mobile.js', 'application/javascript; charset=utf-8'),
    '/generator.js': ('generator.js', 'application/javascript; charset=utf-8'),
    '/enemies.js': ('enemies.js', 'application/javascript; charset=utf-8'),
    '/admin.js': ('admin.js', 'application/javascript; charset=utf-8'),
    '/dados-salvos.js': ('dados-salvos.js', 'application/javascript; charset=utf-8'),
    '/dados-tanques.js': ('dados-tanques.js', 'application/javascript; charset=utf-8'),
    '/dados-inimigos.js': ('dados-inimigos.js', 'application/javascript; charset=utf-8'),
}
# partes do jogo (pasta game/): todos os .js dela
_GAME_DIR = os.path.join(ROOT, 'game')
if os.path.isdir(_GAME_DIR):
    for _n in os.listdir(_GAME_DIR):
        if _n.endswith('.js'):
            FILES['/game/' + _n] = ('game/' + _n, 'application/javascript; charset=utf-8')
# Salvos no computador (na pasta do jogo). São .js para que o jogo consiga ler mesmo aberto direto do
# arquivo (index.html), com o servidor desligado.
#   dados-tanques.js — TODOS os tanques e corpos do jogo (os do jogo e os que você cria, juntos)
#   dados-inimigos.js — TODOS os inimigos das arenas
#   dados-salvos.js  — configurações da partida
SAVE_FILES = {
    'tanks': ('dados-tanques.js', 'window.POLYTANK_TANKS = ',
              '// Polytank Arena: TODOS os tanques e corpos do jogo.\n'
              '// Gravado pelo editor (via server.py). Os tanques que você cria/edita ficam aqui, junto com todos os outros.\n'),
    'enemies': ('dados-inimigos.js', 'window.POLYTANK_ENEMIES = ',
                '// Polytank Arena: TODOS os inimigos das arenas.\n'
                '// Gravado pelo editor de inimigos (via server.py). Os inimigos que você cria/edita ficam aqui, junto com todos os outros.\n'),
    'match': ('dados-salvos.js', 'window.POLYTANK_SAVE = ',
              '// Gerado pelo Polytank Arena: configurações da partida salvas.\n'
              '// Apague este arquivo para voltar ao padrão (a versão anterior fica em dados-salvos.js.bak).\n'),
}
SAVE_KINDS = tuple(SAVE_FILES)
SAVE_NAME, SAVE_VAR = SAVE_FILES['match'][0], SAVE_FILES['match'][1]
TANKS_NAME, TANKS_VAR = SAVE_FILES['tanks'][0], SAVE_FILES['tanks'][1]


def read_js(name, var):
    try:
        with open(os.path.join(ROOT, name), encoding='utf-8') as f:
            text = f.read()
        data = json.loads(text[text.index(var) + len(var):].strip().rstrip(';'))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def load_save():
    data = read_js(SAVE_NAME, SAVE_VAR) or {}
    old_tanks = data.get('tanks')                          # formato antigo: tanques dentro do dados-salvos.js
    out = {k: v for k, v in data.items() if k != 'tanks'}
    tanks = read_js(TANKS_NAME, TANKS_VAR)
    if tanks is not None:
        out['tanks'] = tanks
    elif isinstance(old_tanks, dict):
        out['tanks'] = old_tanks
    enemies = read_js(SAVE_FILES['enemies'][0], SAVE_FILES['enemies'][1])
    match = out.get('match')
    if enemies is not None:
        out['enemies'] = enemies
    elif isinstance(match, dict) and isinstance(match.get('enemies'), list):   # formato antigo: inimigos dentro da partida
        out['enemies'] = {'enemies': match['enemies'], 'savedAt': match.get('savedAt') or 0}
    return out


BACKUP_DIR = os.path.join(ROOT, 'backups-saves')   # cópias datadas de cada versão substituída (guarda as 40 últimas de cada arquivo)
BACKUP_KEEP = 40


def backup_file(path):
    if not os.path.exists(path):
        return
    try:
        import shutil, time
        os.makedirs(BACKUP_DIR, exist_ok=True)
        base = os.path.splitext(os.path.basename(path))[0]
        stamp = time.strftime('%Y-%m-%d_%H-%M-%S', time.localtime(os.path.getmtime(path)))
        dst = os.path.join(BACKUP_DIR, f'{base}_{stamp}.js')
        if not os.path.exists(dst):
            shutil.copy2(path, dst)
        old = sorted(n for n in os.listdir(BACKUP_DIR) if n.startswith(base + '_') and n.endswith('.js'))
        for n in old[:-BACKUP_KEEP]:
            os.remove(os.path.join(BACKUP_DIR, n))
    except OSError:
        pass


def write_save(kind):
    name, var, head = SAVE_FILES[kind]
    if kind != 'match':
        data = saved[kind]
    else:   # dados-salvos.js guarda só as configurações da partida
        data = {'match': saved['match']}
    path = os.path.join(ROOT, name)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(head + var + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    backup_file(path)
    if os.path.exists(path):
        try:
            os.replace(path, path + '.bak')     # guarda a versão anterior, por segurança
        except OSError:
            pass
    os.replace(tmp, path)


saved = load_save()
WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
MAX_FRAME = 4 * 1024 * 1024


class Conn:
    """Fila de saída de um jogador. As "fotos" do mundo não fazem fila: só a mais recente
    é guardada, então uma rede lenta perde fotos velhas em vez de acumular atraso."""
    SNAP_PREFIX = '{"t":"s"'

    def __init__(self, cid, writer):
        self.cid = cid
        self.writer = writer
        self.msgs = deque(maxlen=256)
        self.snap = None
        self.wake = asyncio.Event()

    def send(self, text):
        if text.startswith(self.SNAP_PREFIX):
            self.snap = text
        else:
            self.msgs.append(text)
        self.wake.set()

    async def sender(self):
        try:
            while True:
                await self.wake.wait()
                self.wake.clear()
                while self.msgs or self.snap is not None:
                    if self.msgs:
                        text = self.msgs.popleft()
                    else:
                        text, self.snap = self.snap, None
                    self.writer.write(ws_frame(text.encode('utf-8')))
                    await self.writer.drain()
        except (ConnectionError, OSError):
            pass


conns = {}          # cid -> Conn
host = None         # Conn do host atual
next_cid = 1
PORT = 8070 if GAME else 8080   # portas diferentes: engine e jogo não misturam os saves do navegador
# Só para testes: atraso artificial (ms) em cada sentido, ex.: set POLY_LAG=60
LAG = float(os.environ.get('POLY_LAG', '0')) / 1000


def deliver(c, text):
    if LAG > 0:
        asyncio.get_running_loop().call_later(LAG, c.send, text)
    else:
        c.send(text)


def ws_frame(data, opcode=0x1):
    n = len(data)
    if n < 126:
        head = struct.pack('!BB', 0x80 | opcode, n)
    elif n < 65536:
        head = struct.pack('!BBH', 0x80 | opcode, 126, n)
    else:
        head = struct.pack('!BBQ', 0x80 | opcode, 127, n)
    return head + data


def unmask(data, mask):
    n = len(data)
    if n == 0:
        return b''
    m = (mask * (n // 4 + 1))[:n]
    return (int.from_bytes(data, 'big') ^ int.from_bytes(m, 'big')).to_bytes(n, 'big')


async def read_message(reader, writer):
    """Lê uma mensagem de texto completa. Retorna None quando a conexão fecha."""
    parts = []
    while True:
        b1, b2 = await reader.readexactly(2)
        fin, op = b1 & 0x80, b1 & 0x0F
        masked, n = b2 & 0x80, b2 & 0x7F
        if n == 126:
            n = struct.unpack('!H', await reader.readexactly(2))[0]
        elif n == 127:
            n = struct.unpack('!Q', await reader.readexactly(8))[0]
        if n > MAX_FRAME:
            return None
        mask = await reader.readexactly(4) if masked else None
        data = await reader.readexactly(n)
        if mask:
            data = unmask(data, mask)
        if op == 0x8:                       # close
            return None
        if op == 0x9:                       # ping -> pong
            writer.write(ws_frame(data, 0xA))
            continue
        if op == 0xA:                       # pong
            continue
        parts.append(data)
        if fin:
            return b''.join(parts).decode('utf-8', 'replace')


def lan_urls():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))   # não envia nada; só descobre a interface de rede
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        ips.update(i for i in socket.gethostbyname_ex(socket.gethostname())[2] if not i.startswith('127.'))
    except OSError:
        pass
    return [f'http://{ip}:{PORT}' for ip in sorted(ips)]


def broadcast(text, skip=None):
    for c in list(conns.values()):
        if c is not skip:
            c.send(text)


async def on_message(conn, text):
    global host
    if text.startswith('#'):                      # comandos de controle
        if text == '#host':
            if host is None or host is conn:
                host = conn
                conn.send('#hosted ' + json.dumps([f'http://localhost:{PORT}'] + lan_urls()))
                broadcast('#hostup', skip=conn)
                print(f'[+] jogador {conn.cid} agora é o HOST da partida')
            else:
                conn.send('#error Já existe uma partida hospedada. Clique em "Entrar na partida".')
        elif text == '#status':
            conn.send('#status ' + ('1' if host else '0'))
        elif GAME and text.startswith(('#getsaves', '#save ')):
            return                                  # jogo publicado: nada é gravado no computador
        elif text == '#getsaves':
            # o navegador compara com o que tem e manda o dele se for mais novo (ou adota este)
            if conn.local or conn is host:
                conn.send('#saves ' + json.dumps(saved, ensure_ascii=False, separators=(',', ':')))
        elif text.startswith('#save '):
            # só o host ou um navegador neste mesmo computador podem gravar no arquivo
            _, kind, payload = (text.split(' ', 2) + ['', ''])[:3]
            if kind not in SAVE_KINDS or not (conn is host or conn.local):
                return
            try:
                data = json.loads(payload)
            except ValueError:
                return
            if not isinstance(data, dict):
                return
            old = saved.get(kind)
            if isinstance(old, dict) and (old.get('savedAt') or 0) > (data.get('savedAt') or 0):
                conn.send(f'#saveold {kind}')            # o arquivo já tem algo mais novo: o navegador adota o do arquivo
                conn.send('#saves ' + json.dumps(saved, ensure_ascii=False, separators=(',', ':')))
                return
            saved[kind] = data
            try:
                write_save(kind)
                conn.send(f'#saved {kind}')
                # as outras janelas abertas neste computador recebem a versão nova na hora
                everything = '#saves ' + json.dumps(saved, ensure_ascii=False, separators=(',', ':'))
                for c in list(conns.values()):
                    if c is not conn and c.local:
                        c.send(everything)
                print(f'[s] {({"tanks": "tanques", "enemies": "inimigos"}).get(kind, "configurações da partida")} salvos em {SAVE_FILES[kind][0]}')
            except OSError as e:
                conn.send(f'#error Não foi possível salvar no computador: {e}')
        return
    if conn is host:
        # host -> "cid|json" (um jogador) ou "*|json" (todos)
        target, _, payload = text.partition('|')
        if target == '*':
            for c in list(conns.values()):
                if c is not conn:
                    deliver(c, payload)
        else:
            c = conns.get(int(target)) if target.isdigit() else None
            if c:
                deliver(c, payload)
    elif host is not None:
        deliver(host, f'{conn.cid}|{text}')            # jogador -> host


async def websocket(reader, writer, headers):
    global host, next_cid
    key = headers.get('sec-websocket-key', '')
    accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
    writer.write((
        'HTTP/1.1 101 Switching Protocols\r\n'
        'Upgrade: websocket\r\nConnection: Upgrade\r\n'
        f'Sec-WebSocket-Accept: {accept}\r\n\r\n').encode())
    await writer.drain()
    sock = writer.get_extra_info('socket')
    if sock is not None:
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
    try:
        writer.transport.set_write_buffer_limits(high=32 * 1024)   # buffer pequeno = menos atraso acumulado
    except Exception:
        pass
    conn = Conn(next_cid, writer)
    next_cid += 1
    peer = writer.get_extra_info('peername')
    # 'local' = navegador neste mesmo computador (pelo localhost ou pelo IP da rede)
    own = {u.split('//')[1].rsplit(':', 1)[0] for u in lan_urls()}
    conn.local = bool(peer) and (peer[0] in ('127.0.0.1', '::1', '::ffff:127.0.0.1') or peer[0] in own)
    conns[conn.cid] = conn
    sender = asyncio.create_task(conn.sender())
    peer = writer.get_extra_info('peername')
    print(f'[+] conexão {conn.cid} de {peer[0] if peer else "?"}')
    try:
        while True:
            text = await read_message(reader, writer)
            if text is None:
                break
            await on_message(conn, text)
    except (asyncio.IncompleteReadError, ConnectionError, OSError):
        pass
    finally:
        conns.pop(conn.cid, None)
        sender.cancel()
        if host is conn:
            host = None
            broadcast('#hostleft')
            print(f'[-] o HOST ({conn.cid}) saiu — partida encerrada')
        else:
            if host is not None:
                host.send(f'#leave {conn.cid}')
            print(f'[-] conexão {conn.cid} saiu')
        try:
            writer.close()
        except Exception:
            pass


async def handle(reader, writer):
    try:
        req = await asyncio.wait_for(reader.readuntil(b'\r\n\r\n'), 10)
    except Exception:
        writer.close()
        return
    lines = req.decode('latin1').split('\r\n')
    try:
        method, path, _ = lines[0].split(' ', 2)
    except ValueError:
        writer.close()
        return
    headers = {}
    for line in lines[1:]:
        k, sep, v = line.partition(':')
        if sep:
            headers[k.strip().lower()] = v.strip()
    path = path.split('?', 1)[0]
    if path == '/ws' and headers.get('upgrade', '').lower() == 'websocket':
        await websocket(reader, writer, headers)
        return
    entry = FILES.get(path)
    missing = {'/' + n: v for n, v, _ in SAVE_FILES.values()}
    if path in missing and method in ('GET', 'HEAD') and not os.path.exists(os.path.join(ROOT, path[1:])):
        body = (missing[path] + 'null;\n').encode()
        writer.write((f'HTTP/1.1 200 OK\r\nContent-Type: application/javascript; charset=utf-8\r\nContent-Length: {len(body)}\r\n'
                      'Cache-Control: no-cache\r\nConnection: close\r\n\r\n').encode() + (body if method == 'GET' else b''))
        await writer.drain()
        writer.close()
        return
    if entry and method in ('GET', 'HEAD'):
        name, ctype = entry
        try:
            with open(os.path.join(ROOT, name), 'rb') as f:
                body = f.read()
            head = (f'HTTP/1.1 200 OK\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n'
                    'Cache-Control: no-cache\r\nConnection: close\r\n\r\n').encode()
            writer.write(head + (body if method == 'GET' else b''))
        except OSError:
            writer.write(b'HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
    else:
        writer.write(b'HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found')
    try:
        await writer.drain()
    finally:
        writer.close()


async def main():
    server = await asyncio.start_server(handle, '0.0.0.0', PORT)
    print('=' * 60)
    print(' POLYTANK ARENA — ' + ('jogo' if GAME else 'ENGINE (editores e saves no computador)'))
    print('=' * 60)
    print(f' Neste computador:   http://localhost:{PORT}')
    for url in lan_urls():
        print(f' Outros na rede:     {url}')
    print('\n Abra o endereço no navegador, clique em "Hospedar partida";')
    print(' os amigos abrem o endereço da rede e clicam em "Entrar na partida".')
    print(' (Se o Windows perguntar, permita o Python no Firewall para redes privadas.)')
    print(' Feche esta janela (ou Ctrl+C) para encerrar.\n')
    if getattr(sys, 'frozen', False) and not os.environ.get('POLYTANK_SEM_NAVEGADOR'):   # executável: já abre o jogo no navegador
        import webbrowser
        webbrowser.open(f'http://localhost:{PORT}')
    async with server:
        await server.serve_forever()


def run():
    global PORT
    if len(sys.argv) > 1:
        PORT = int(sys.argv[1])
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print('\nServidor encerrado.')
    except OSError as e:
        if getattr(e, 'winerror', None) == 10048 or e.errno in (98, 10048, 48):
            if getattr(sys, 'frozen', False):    # já está aberto em outra janela: só abre o navegador nele
                import webbrowser
                webbrowser.open(f'http://localhost:{PORT}')
                return
            print(f'\n[ERRO] A porta {PORT} já está em uso — provavelmente o servidor já está rodando')
            print('       em outra janela/terminal. Feche o outro ou use outra porta, por exemplo:')
            print(f'       py server.py {PORT + 1}')
            sys.exit(1)
        raise


if __name__ == '__main__':
    run()
