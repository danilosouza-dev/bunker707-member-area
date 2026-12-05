#!/usr/bin/env bash
# Monta o Live Bunker707.app (docs/30 D145) no Mac com Apple Silicon: compila a captura de voz e o desfoque (Xcode Command Line Tools),
# empacota com o Electron e assina sem certificado (assinatura local, "adhoc": sem a conta paga da Apple, o Mac pede para
# abrir pelo botao direito na primeira vez). Saida: out/Live Bunker707.app e out/Live-Bunker707-mac.zip.
set -euo pipefail
cd "$(dirname "$0")"
npm ci --no-audit --no-fund
mkdir -p out
swiftc -O nativo/captura.swift -o out/captura
# O desfoque da tela por baixo do desenho (desenho/veu.js): um modulo do Node; os simbolos da Node-API sao resolvidos pelo
# Electron ao carregar. Sem ele o aplicativo usa o vidro fosco do Mac no lugar.
clang++ -bundle -undefined dynamic_lookup -fobjc-arc -std=c++17 -O2 -arch arm64 -mmacosx-version-min=14.0 -framework Cocoa -o out/desfoque.node nativo/window-blur.mm
codesign --force -s - out/desfoque.node
node empacotar.mjs
app="out/Live Bunker707-darwin-arm64/Live Bunker707.app"
codesign --force --deep -s - "$app"
rm -rf "out/Live Bunker707.app" out/Live-Bunker707-mac.zip
mv "$app" "out/Live Bunker707.app"
rm -rf "out/Live Bunker707-darwin-arm64"
(cd out && ditto -c -k --keepParent "Live Bunker707.app" Live-Bunker707-mac.zip)
echo "pronto: out/Live Bunker707.app e out/Live-Bunker707-mac.zip"
