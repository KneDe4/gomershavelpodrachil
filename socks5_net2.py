import argparse
import asyncio
import socket
import struct
import subprocess
import sys


def get_interface_ipv4(name: str) -> str:
    """Находит IPv4-адрес в Windows по имени сети (профиля) или адаптера."""
    ps_script = f"""
    $p = Get-NetConnectionProfile | Where-Object {{ $_.Name -eq '{name}' }} | Select-Object -First 1
    if ($p) {{
        (Get-NetIPAddress -InterfaceIndex $p.InterfaceIndex -AddressFamily IPv4 | Select-Object -First 1).IPAddress
    }} else {{
        (Get-NetIPAddress -InterfaceAlias '{name}' -AddressFamily IPv4 | Select-Object -First 1).IPAddress
    }}
    """
    res = subprocess.run(
        ["powershell", "-NoProfile", "-Command", ps_script],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="ignore",
    )
    ip = res.stdout.strip()
    if not ip:
        raise RuntimeError(
            f"Не удалось найти IPv4 для '{name}'. "
            "Проверьте имя сети в 'Панель управления -> Сеть и Интернет' или передайте IP вручную через --bind-ip."
        )
    return ip


async def pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            writer.write(data)
            await writer.drain()
    except Exception:
        pass
    finally:
        writer.close()


async def handle_client(
    client_reader: asyncio.StreamReader,
    client_writer: asyncio.StreamWriter,
    out_ip: str,
):
    remote_writer = None
    try:
        # 1. Приветствие SOCKS5: VER, NMETHODS
        header = await client_reader.readexactly(2)
        ver, nmethods = header[0], header[1]
        if ver != 5:
            return
        await client_reader.readexactly(nmethods)
        # Отвечаем: версия 5, без авторизации (0x00)
        client_writer.write(b"\x05\x00")
        await client_writer.drain()

        # 2. Запрос: VER, CMD, RSV, ATYP
        req = await client_reader.readexactly(4)
        ver, cmd, _, atyp = req
        if ver != 5 or cmd != 1:  # Поддерживаем только CONNECT (0x01)
            client_writer.write(b"\x05\x07\x00\x01\x00\x00\x00\x00\x00\x00")
            await client_writer.drain()
            return

        if atyp == 1:  # IPv4
            dst_addr = socket.inet_ntoa(await client_reader.readexactly(4))
        elif atyp == 3:  # Домен
            length = (await client_reader.readexactly(1))[0]
            dst_addr = (await client_reader.readexactly(length)).decode("utf-8", errors="ignore")
        elif atyp == 4:  # IPv6
            dst_addr = socket.inet_ntop(socket.AF_INET6, await client_reader.readexactly(16))
        else:
            return

        dst_port = struct.unpack("!H", await client_reader.readexactly(2))[0]

        # 3. Подключаемся к цели, привязывая исходящий сокет к IP 'Сеть 2'
        remote_reader, remote_writer = await asyncio.open_connection(
            host=dst_addr,
            port=dst_port,
            local_addr=(out_ip, 0),
        )

        # Успешный ответ клиенту
        client_writer.write(b"\x05\x00\x00\x01\x00\x00\x00\x00\x00\x00")
        await client_writer.drain()

        # 4. Двусторонняя пересылка данных
        await asyncio.gather(
            pipe(client_reader, remote_writer),
            pipe(remote_reader, client_writer),
        )
    except Exception:
        try:
            client_writer.write(b"\x05\x05\x00\x01\x00\x00\x00\x00\x00\x00")
            await client_writer.drain()
        except Exception:
            pass
    finally:
        client_writer.close()
        if remote_writer is not None:
            remote_writer.close()


async def main():
    parser = argparse.ArgumentParser(description="Локальный SOCKS5 прокси через выбранную сеть")
    parser.add_argument("--listen-host", default="127.0.0.1", help="Локальный адрес (по умолчанию 127.0.0.1)")
    parser.add_argument("--listen-port", type=int, default=1080, help="Локальный порт (по умолчанию 1080)")
    parser.add_argument("--iface", default="Сеть 2", help="Имя сети или адаптера (по умолчанию 'Сеть 2')")
    parser.add_argument("--bind-ip", default=None, help="Указать исходящий IPv4 вручную вместо автопоиска")
    args = parser.parse_args()

    out_ip = args.bind_ip or get_interface_ipv4(args.iface)
    print(f"[+] Исходящий интерфейс '{args.iface}' -> IP: {out_ip}", flush=True)

    server = await asyncio.start_server(
        lambda r, w: handle_client(r, w, out_ip),
        args.listen_host,
        args.listen_port,
    )
    print(f"[+] SOCKS5 запущен на {args.listen_host}:{args.listen_port}", flush=True)

    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[*] Остановлено.")
        sys.exit(0)
