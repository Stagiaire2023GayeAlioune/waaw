/**
 * Conversion PFX → fullchain.pem + privkey.pem (pour Nginx).
 * Usage (depuis le dossier backend) :
 *   node scripts/pfx-to-pem.js [mot_de_passe]
 * Ou : set PFX_PASSWORD=xxx && node scripts/pfx-to-pem.js
 *
 * Fichiers par défaut : C:\certificats\waaw.pfx → C:\certificats\waaw\*.pem
 */
const fs = require('fs');
const path = require('path');

const PFX_PATH = process.env.PFX_PATH || 'C:\\certificats\\waaw.pfx';
const OUT_DIR = process.env.PFX_OUT_DIR || 'C:\\certificats\\waaw';
const password = process.argv[2] || process.env.PFX_PASSWORD || '';

if (!password) {
  console.error('Usage: node scripts/pfx-to-pem.js <mot_de_passe_pfx>');
  console.error('   ou: set PFX_PASSWORD=xxx && node scripts/pfx-to-pem.js');
  process.exit(1);
}

let forge;
try {
  forge = require('node-forge');
} catch (e) {
  console.error('Installez node-forge : npm install node-forge');
  process.exit(1);
}

const pfxBuf = fs.readFileSync(PFX_PATH);
const pfxDer = forge.util.createBuffer(pfxBuf.toString('binary'));
const pfxAsn1 = forge.asn1.fromDer(pfxDer);
const pfx = forge.pkcs12.pkcs12FromAsn1(pfxAsn1, password);

const certBags = pfx.getBags({ bagType: forge.pki.oids.certBag });
const pkeyBags = pfx.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });

const certs = (certBags[forge.pki.oids.certBag] || []).map(b => b.cert);
const pkey = (pkeyBags[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0];

if (!pkey || !pkey.key) {
  console.error('Clé privée introuvable dans le PFX (mauvais mot de passe ?).');
  process.exit(1);
}
if (!certs.length) {
  console.error('Aucun certificat trouvé dans le PFX.');
  process.exit(1);
}

const privkeyPem = forge.pki.privateKeyToPem(pkey.key);
const fullchainPem = certs.map(c => forge.pki.certificateToPem(c)).join('');

if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
}

const privkeyPath = path.join(OUT_DIR, 'privkey.pem');
const fullchainPath = path.join(OUT_DIR, 'fullchain.pem');

fs.writeFileSync(privkeyPath, privkeyPem, 'utf8');
fs.writeFileSync(fullchainPath, fullchainPem, 'utf8');

console.log('OK:', privkeyPath);
console.log('OK:', fullchainPath);
