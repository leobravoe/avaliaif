// Confere, só com handshakes TLS (sem ler dados do projeto), se cada host
// público usado pelo AvaliaIF negocia a troca de chaves pós-quântica híbrida
// X25519MLKEM768, quais versões de TLS aceita e com que chave o certificado é
// assinado. Exige Node com OpenSSL 3.5 ou superior (Node 24 já traz).
// Uso: node scripts/seguranca/tls-pq.mjs [host ...]
import tls from 'node:tls'

const PQ_GROUP = 'X25519MLKEM768'

const DEFAULT_HOSTS = [
  'leobravoe.github.io',
  'avaliaif-516321.firebaseapp.com',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'accounts.google.com',
  'apis.google.com',
  'www.gstatic.com',
  // App Check (06/12/2026): troca do token e script do reCAPTCHA Enterprise.
  'content-firebaseappcheck.googleapis.com',
  'www.google.com',
]

const handshake = (host, options) =>
  new Promise((resolve) => {
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 10000, ...options }, () => {
      const result = { ok: true, protocol: socket.getProtocol(), cert: socket.getPeerCertificate() }
      socket.end()
      resolve(result)
    })
    socket.on('timeout', () => {
      socket.destroy()
      resolve({ ok: false, error: 'tempo esgotado' })
    })
    socket.on('error', (error) => resolve({ ok: false, error: error.code ?? error.message }))
  })

const certKey = (cert) => {
  if (!cert || !cert.subject) return '?'
  if (cert.asn1Curve) return `EC ${cert.asn1Curve}`
  if (cert.bits) return `RSA ${cert.bits}`
  return '?'
}

const checkHost = async (host) => {
  const pq = await handshake(host, { ecdhCurve: PQ_GROUP, minVersion: 'TLSv1.3' })
  const versions = {}
  for (const version of ['TLSv1.3', 'TLSv1.2', 'TLSv1.1', 'TLSv1']) {
    const legacy = version === 'TLSv1.1' || version === 'TLSv1'
    const result = await handshake(host, {
      minVersion: version,
      maxVersion: version,
      // Sem rebaixar o nível de segurança local, o próprio OpenSSL recusa
      // TLS 1.0/1.1 e esconderia a resposta do servidor.
      ...(legacy ? { ciphers: 'DEFAULT@SECLEVEL=0' } : {}),
    })
    versions[version] = result.ok
  }
  const cert = pq.ok ? pq.cert : (await handshake(host, {})).cert
  return {
    host,
    pq: pq.ok ? PQ_GROUP : `não (${pq.error})`,
    tls13: versions['TLSv1.3'],
    tls12: versions['TLSv1.2'],
    tls11: versions['TLSv1.1'],
    tls10: versions['TLSv1'],
    cert: certKey(cert),
    validTo: cert?.valid_to ?? '?',
  }
}

const main = async () => {
  if (!process.versions.openssl || Number(process.versions.openssl.split('.').slice(0, 2).join('.')) < 3.5) {
    console.error(`OpenSSL ${process.versions.openssl} não conhece ${PQ_GROUP}; use Node 24 ou superior.`)
    process.exit(2)
  }
  const hosts = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_HOSTS
  const rows = []
  for (const host of hosts) rows.push(await checkHost(host))
  console.table(rows)
  const semPq = rows.filter((row) => row.pq !== PQ_GROUP)
  const legado = rows.filter((row) => row.tls10 || row.tls11)
  if (semPq.length) console.log(`Sem troca de chaves pós-quântica: ${semPq.map((row) => row.host).join(', ')}`)
  // Informativo: os front ends do Google ainda aceitam TLS 1.0/1.1 para
  // clientes antigos; navegadores atuais não negociam essas versões.
  if (legado.length) console.log(`Aceitam TLS 1.0 ou 1.1 (controle do provedor): ${legado.map((row) => row.host).join(', ')}`)
  process.exitCode = semPq.length ? 1 : 0
}

main()
