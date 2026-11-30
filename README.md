# BitKeys

BitKeys is a tool for exploring the Bitcoin private key space. It generates Bitcoin addresses from private keys and checks their balances via the Blockchain.info API.

**Live Demo:** https://bitkeys.netlify.app

**Telegram:** [@bitkeysapp](https://t.me/bitkeysapp)

## Features

- **Manual Mode**: Navigate through pages of 128 addresses, select specific pages or positions
- **Auto Mode**: Automatically scan random pages until a balance is found
- **Puzzle Mode**: Search for keys to Bitcoin Puzzle addresses with real rewards
- **History**: All found addresses with balance or transaction history are saved locally
- **Multilingual**: English and Russian interface

## Getting Started

```bash
npm install
npm start
```

Open [http://localhost:3000](http://localhost:3000) to view in browser.

## Build

```bash
npm run build
```

## Security

Puzzle keys are generated in the browser. Use a strong recovery passphrase before starting a search and keep it outside the site. New puzzle finds are saved in Puzzle History as encrypted local backups. The passphrase is required to recover the key after a reload. Keep a separate copy of any key you need to retain if the browser clears its site data.

Puzzle finds saved by older versions remain readable and may contain plaintext keys. Back up those keys before clearing site data. Use a trusted build when searching for or unlocking a key.

## Disclaimer

This project is for educational purposes only. Never spend bitcoins you find — they may belong to someone else.
