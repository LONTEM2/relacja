#!/bin/sh
# Buduje ../Relacja.exe. Testy i kompilacja idą równolegle; exe powstaje tylko, gdy testy przejdą.
set -e; cd "$(dirname "$0")"
node --test test/*.test.mjs >dist/test.log 2>&1 & T=$!
node build.mjs; gzip -9 -n -k -f dist/index.html
dotnet build host/Relacja.csproj -c Release -v q --nologo -o dist/bin >dist/build.log 2>&1 || { cat dist/build.log; exit 1; }
wait $T || { cat dist/test.log; exit 1; }
cp dist/bin/Relacja.exe ../Relacja.exe; grep -E "pass|fail" dist/test.log; ls -la ../Relacja.exe
