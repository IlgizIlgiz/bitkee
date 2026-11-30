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

Puzzle keys are generated in the browser. Use a strong recovery passphrase before starting a search and keep it outside the site. New puzzle finds are saved in Puzzle History as encrypted local backups. Download the encrypted backup and keep it separately from your passphrase. Open the file from Puzzle History and unlock it with the original passphrase if you move to another browser.

Puzzle finds saved by older versions remain readable and may contain plaintext keys. Back up those keys before clearing site data. Use a trusted build when searching for or unlocking a key.

## Claim a Bitcoin Puzzle reward

Enter your own Bitcoin mainnet payout address before starting an eligible public puzzle. You can leave it blank to search and save the key without setting up a payout.

After a match, review the confirmed outputs and the current Slipstream fee quote. Adjust the fee rate and verify the recipient, total fee, and payout before selecting **Send via MARA**. BitKeys signs in the browser and sends the signed transaction directly to Slipstream. MARA sees the puzzle public key before confirmation. Confirmations depend on MARA's selection and mining. A high fee cannot guarantee a block.

Keep the saved transaction ID after submission. For an ambiguous response, BitKeys checks the ID before retrying and can only resend the same transaction. Open the find in Puzzle History to check its status after a reload.

## Disclaimer

This project is for educational purposes. Claim only publicly offered Bitcoin Puzzle rewards. Funds found outside an authorized challenge may belong to someone else.
