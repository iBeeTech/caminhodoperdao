#!/usr/bin/env python3
"""
Gera public/iphone.mobileconfig: o "atalho" do Caminho do Perdão para iPhone.

É um perfil de configuração da Apple com um Web Clip. Ao abrir o arquivo no
Safari e instalar em Ajustes, o iPhone põe o ícone do Caminho na tela de
início e abre o site em tela cheia, como o "Adicionar à Tela de Início".

O perfil não é assinado, por isso o iPhone mostra "Não verificado" na hora de
instalar. Isso é esperado e não muda nada no aparelho além do ícone.

Como rodar (da raiz do repositório):
    python3 -I scripts/gerar-perfil-iphone.py

Rode de novo quando o ícone (public/icons/apple-touch-icon.png), o nome ou o
endereço do app mudarem. Os identificadores são fixos: instalar a versão nova
substitui a antiga no iPhone, sem criar um segundo ícone.
"""

import json
import plistlib
import sys
import uuid
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
ICONE = RAIZ / "public" / "icons" / "apple-touch-icon.png"
SAIDA = RAIZ / "public" / "iphone.mobileconfig"

MANIFESTO = RAIZ / "public" / "manifest.json"
SITE = "https://caminhodoperdao.com.br"

ID_BASE = "br.com.caminhodoperdao.atalho"
# UUIDs fixos, derivados do identificador, para o arquivo sair igual sempre.
UUID_PERFIL = str(uuid.uuid5(uuid.NAMESPACE_DNS, ID_BASE)).upper()
UUID_WEBCLIP = str(uuid.uuid5(uuid.NAMESPACE_DNS, ID_BASE + ".webclip")).upper()


def main() -> int:
    icone = ICONE.read_bytes()
    if not icone.startswith(b"\x89PNG"):
        print(f"{ICONE} não é PNG", file=sys.stderr)
        return 1

    # Mesmo endereço que o app instalado abre (start_url do manifest), para o
    # atalho cair no login do modo aplicativo.
    start_url = json.loads(MANIFESTO.read_text(encoding="utf-8"))["start_url"]
    url_app = SITE + start_url

    web_clip = {
        "PayloadType": "com.apple.webClip.managed",
        "PayloadVersion": 1,
        "PayloadIdentifier": ID_BASE + ".webclip",
        "PayloadUUID": UUID_WEBCLIP,
        "PayloadDisplayName": "Caminho do Perdão",
        "PayloadDescription": "Ícone do Caminho do Perdão na tela de início.",
        "Label": "Caminho do Perdão",
        "URL": url_app,
        "Icon": icone,
        "IsRemovable": True,
        "FullScreen": True,
        "Precomposed": True,
        "IgnoreManifestScope": False,
    }

    perfil = {
        "PayloadType": "Configuration",
        "PayloadVersion": 1,
        "PayloadIdentifier": ID_BASE,
        "PayloadUUID": UUID_PERFIL,
        "PayloadDisplayName": "Caminho do Perdão",
        "PayloadDescription": (
            "Coloca o ícone do Caminho do Perdão na tela de início do iPhone. "
            "Ele abre o site em tela cheia, como um aplicativo. "
            "Não muda mais nada no aparelho e pode ser apagado quando quiser."
        ),
        "PayloadOrganization": "Caminho do Perdão",
        "PayloadRemovalDisallowed": False,
        "PayloadContent": [web_clip],
    }

    SAIDA.write_bytes(plistlib.dumps(perfil, fmt=plistlib.FMT_XML, sort_keys=True))
    print(f"Gerado {SAIDA.relative_to(RAIZ)} ({SAIDA.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
