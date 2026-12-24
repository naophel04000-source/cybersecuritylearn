/** SHA-256 synchrone (le navigateur ne le propose qu'en asynchrone). Vérifié contre les vecteurs officiels. */
const primes = Array.from({ length: 311 }, (_, i) => i + 2).filter((n) => { for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true })
const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0
const K = primes.slice(0, 64).map((p) => frac(Math.cbrt(p)))
const H = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)))
const rot = (x: number, n: number) => (x >>> n) | (x << (32 - n))

export function sha256(text: string): string {
  const data = new TextEncoder().encode(text)
  const size = Math.ceil((data.length + 9) / 64) * 64
  const bytes = new Uint8Array(size)
  bytes.set(data)
  bytes[data.length] = 0x80
  const view = new DataView(bytes.buffer)
  view.setUint32(size - 8, Math.floor((data.length * 8) / 2 ** 32))
  view.setUint32(size - 4, data.length * 8)
  const h = [...H]
  const w = new Int32Array(64)
  for (let at = 0; at < size; at += 64) {
    for (let i = 0; i < 64; i++) {
      const [a, b] = [w[i - 15] ?? 0, w[i - 2] ?? 0]
      w[i] = i < 16 ? view.getInt32(at + i * 4) : (w[i - 16]! + (rot(a, 7) ^ rot(a, 18) ^ (a >>> 3)) + w[i - 7]! + (rot(b, 17) ^ rot(b, 19) ^ (b >>> 10))) | 0
    }
    let [a, b, c, d, e, f, g, last] = h as [number, number, number, number, number, number, number, number]
    for (let i = 0; i < 64; i++) {
      const one = (last + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0
      const two = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
      ;[last, g, f, e, d, c, b, a] = [g, f, e, (d + one) | 0, c, b, a, (one + two) | 0]
    }
    ;[a, b, c, d, e, f, g, last].forEach((v, i) => { h[i] = (h[i]! + v) | 0 })
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('')
}

export const toBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
export function fromBase64(text: string): string | null {
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

/** Empreinte d'un mot de passe, au format de /etc/shadow. */
// shortcut: un seul tour de SHA-256 au lieu des 5000 de sha512crypt. Même usage pour le joueur ; à changer si une mission parle du nombre de tours.
export const hashPassword = (password: string, salt: string) => `$6$${salt}$${toBase64(sha256(salt + password)).slice(0, 43)}`
export const checkPassword = (password: string, hash: string) => {
  const salt = hash.match(/^\$6\$([^$]*)\$/)?.[1]
  return salt !== undefined && hashPassword(password, salt) === hash
}

/** Chiffrement par mot de passe : un flux tiré de SHA-256, avec une empreinte pour reconnaître un mauvais mot de passe. */
// shortcut: ce n'est pas l'AES annoncé par openssl, seulement le même comportement. Rien de réel n'est protégé ici.
const stream = (text: string, key: string) => [...text].map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ parseInt(sha256(`${key}${i >> 5}`).slice((i % 32) * 2, (i % 32) * 2 + 2), 16))).join('')
export const encrypt = (text: string, password: string) => {
  const salt = sha256(password + text).slice(0, 8)
  return btoa(`Salted__${salt}${stream(sha256(text).slice(0, 8) + btoa(String.fromCharCode(...new TextEncoder().encode(text))), password + salt)}`)
}
export function decrypt(data: string, password: string): string | null {
  let raw = ''
  try { raw = atob(data.replace(/\s/g, '')) } catch { return null }
  if (!raw.startsWith('Salted__')) return null
  const clear = stream(raw.slice(16), password + raw.slice(8, 16))
  const text = fromBase64(clear.slice(8))
  return text !== null && sha256(text).slice(0, 8) === clear.slice(0, 8) ? text : null
}
