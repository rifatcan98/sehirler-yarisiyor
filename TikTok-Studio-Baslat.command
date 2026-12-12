#!/bin/bash
# Şehirler Yarışıyor — TikTok LIVE Studio için Cloudflare tüneli (macOS).
# Finder'da çift tıklayın. Kapatmak için Terminal'de Ctrl + C.
cd "$(dirname "$0")" || exit 1

# Finder'dan açılınca Homebrew / nvm yolları yüklenmeyebilir.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 && [ -s "$HOME/.nvm/nvm.sh" ]; then
  . "$HOME/.nvm/nvm.sh"
fi

pause_and_exit() {
  echo
  read -n 1 -s -r -p "Kapatmak için bir tuşa basın..."
  echo
  exit "${1:-0}"
}

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js bulunamadı. https://nodejs.org adresinden LTS sürümünü kurup tekrar deneyin."
  pause_and_exit 1
fi

if [ ! -d node_modules ]; then
  echo "İlk açılış: bağımlılıklar kuruluyor (npm install)..."
  npm install || pause_and_exit 1
fi

npm run tunnel
pause_and_exit $?
