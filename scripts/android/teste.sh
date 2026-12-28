#!/usr/bin/env bash
# Android de teste com dois apps: o Cuidar+ e um "outro app de saúde". Um grava, o outro recebe.
set -eu
# No fim, dando certo ou não: por que o app fechou (se fechou) e as telas, só com dados inventados.
fim() {
  c=$?
  echo "== REGISTRO DO APP"
  adb logcat -d -b crash | tail -50 || true
  adb logcat -d -b events | grep -E "am_(crash|anr|kill|proc_died)" | grep -E "cuidarmais|outroapp" | tail -25 || true
  adb logcat -d | grep -E "cuidarmais|outroapp|chromium|Zygote|libc  " | tail -60 || true
  adb logcat -d -s CuidarWidgets:V AppWidgetHostView:W | tail -30 || true
  for f in tela-*.png; do
    echo "FOTO $f $(convert "$f" -resize 540x -quality 60 jpg:- | base64 -w0)"
  done
  exit $c
}
trap fim EXIT
CUIDAR=br.com.cuidarmais.app
OUTRO=br.teste.outroapp
# Os serviços do Google deste Android se reiniciam nos primeiros minutos e derrubam junto os apps
# abertos. Só nesse caso, abre de novo; qualquer outro fechamento continua sendo erro.
abrir() {
  for _ in 1 2 3; do
    adb logcat -b events -c
    adb shell am start -W -n "$1/br.com.cuidarmais.app.MainActivity"
    sleep 20
    adb shell pidof "$1" && return 0
    adb logcat -d -b events | grep am_kill | grep "$1" | grep "depends on provider com.google.android.gms" || return 1
    echo "Os serviços do Google derrubaram o app: abrindo de novo"
  done
  return 1
}
adb logcat -G 8M
adb install -r cuidar.apk

# Espera os serviços do Google pararem de se reiniciar: 60 segundos com o mesmo processo.
antes= ; calmo=0
for _ in $(seq 30); do
  gms=$(adb shell pidof com.google.android.gms.persistent || true)
  if [ -n "$gms" ] && [ "$gms" = "$antes" ]; then calmo=$((calmo + 10)); else calmo=0; fi
  antes=$gms
  [ $calmo -ge 60 ] && break
  sleep 10
done

if [ "${1:-saude}" = widgets ]; then
  # Coloca os cinco widgets na tela inicial, com dados de mentira, e toca neles.
  abrir $CUIDAR
  timeout 480 node scripts/android/teste-widgets.mjs
  exit 0
fi

adb install -r outro.apk
passo() { # app, etapa
  for p in $(adb shell dumpsys package "$1" | grep -o 'android.permission.health.[A-Z_0-9]*' | sort -u); do
    adb shell pm grant "$1" "$p" || true # este Android não conhece todas
  done
  adb shell am force-stop $CUIDAR
  adb shell am force-stop $OUTRO
  abrir "$1"
  adb forward --remove-all
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$(adb shell pidof "$1" | tr -d '\r')"
  adb exec-out screencap -p > "tela-$2.png" || true
  node scripts/android/teste.mjs "$2"
}
passo $OUTRO gravar
passo $CUIDAR trocar
passo $OUTRO conferir
