#!/usr/bin/env bash
# Android de teste com dois apps: o Cuidar+ e um "outro app de saúde". Um grava, o outro recebe.
set -eux
CUIDAR=br.com.cuidarmais.app
OUTRO=br.teste.outroapp
adb install -r cuidar.apk
adb install -r outro.apk
passo() { # app, etapa
  for p in $(adb shell dumpsys package "$1" | grep -o 'android.permission.health.[A-Z_0-9]*' | sort -u); do
    adb shell pm grant "$1" "$p" || true # este Android não conhece todas
  done
  adb shell am force-stop $CUIDAR
  adb shell am force-stop $OUTRO
  adb shell am start -W -n "$1/br.com.cuidarmais.app.MainActivity"
  sleep 20
  adb forward --remove-all
  adb forward tcp:9222 "localabstract:webview_devtools_remote_$(adb shell pidof "$1" | tr -d '\r')"
  adb exec-out screencap -p > "tela-$2.png" || true
  node scripts/android/teste.mjs "$2"
}
passo $OUTRO gravar
passo $CUIDAR trocar
passo $OUTRO conferir

# Widgets: coloca os cinco na tela inicial, com dados de mentira, e toca neles.
adb shell am force-stop $OUTRO
adb shell am force-stop $CUIDAR
adb shell am start -W -n "$CUIDAR/.MainActivity"
sleep 15
adb logcat -c
falhou=0
timeout 420 node scripts/android/teste-widgets.mjs || falhou=1
set +x
adb logcat -d -s AndroidRuntime:E CuidarWidgets:V AppWidgetHostView:W | tail -60
# As telas (só dados inventados) também vão no registro, em tamanho pequeno.
for f in tela-widget-*.png; do
  echo "FOTO $f $(convert "$f" -resize 540x -quality 60 jpg:- | base64 -w0)"
done
exit $falhou
