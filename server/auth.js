import { DatabaseSync } from 'node:sqlite'
import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual
} from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const dbPath = resolve(process.env.DB_PATH || './data/a-to-z-ai.sqlite')
mkdirSync(dirname(dbPath), { recursive: true })

const db = new DatabaseSync(dbPath)
db.exec('PRAGMA journal_mode = WAL')
db.exec('PRAGMA foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS daily_usage (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    usage_date TEXT NOT NULL,
    message_count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, usage_date)
  );
`)

const SESSION_DAYS = 30
const FREE_DAILY_LIMIT = Math.max(
  1,
  Number.parseInt(process.env.FREE_DAILY_MESSAGE_LIMIT || '50', 10) || 50
)

const attempts = new Map()
const hashToken = token =>
  createHash('sha256').update(token).digest('hex')

function getCookie(req, name) {
  const cookies = (req.headers.cookie || '').split(';')
  for (const item of cookies) {
    const [key, ...value] = item.trim().split('=')
    if (key === name) return decodeURIComponent(value.join('='))
  }
  return null
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `atoz_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`
  )
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader(
    'Set-Cookie',
    `atoz_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`
  )
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.created_at
  }
}

function createSession(userId, res) {
  const token = randomBytes(32).toString('hex')
  const now = Date.now()
  const expiresAt = now + SESSION_DAYS * 86400000

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(hashToken(token), userId, expiresAt, now)

  setSessionCookie(res, token)
}

function getCurrentUser(req) {
  const token = getCookie(req, 'atoz_session')
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null

  const session = db.prepare(`
    SELECT users.id, users.name, users.email, users.created_at
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?
  `).get(hashToken(token), Date.now())

  return session || null
}

function rateLimited(req, res, action) {
  const key = `${action}:${req.ip || req.socket.remoteAddress || 'unknown'}`
  const now = Date.now()
  const entry = attempts.get(key) || { count: 0, started: now }

  if (now - entry.started > 15 * 60 * 1000) {
    entry.count = 0
    entry.started = now
  }

  entry.count += 1
  attempts.set(key, entry)

  if (entry.count > 10) {
    res.status(429).json({ error: 'Too many attempts. Please try again later.' })
    return true
  }
  return false
}

export function requireAuth(req, res, next) {
  console.log('[AUTH CHECK]', req.method, req.path, 'cookie present:', Boolean(req.headers.cookie))
  const user = getCurrentUser(req)
  if (!user) {
    console.log('[AUTH BLOCKED] No valid session')
    return res.status(401).json({ error: 'Please log in to continue.' })
  }
  console.log('[AUTH PASSED]', user.id)
  req.user = user
  next()
}

function getUsageDate() {
  return new Date(Date.now() + 6 * 60 * 60 * 1000)
    .toISOString().slice(0, 10)
}

export function reserveDailyUsage(userId) {
  const date = getUsageDate()
  const row = db.prepare(`
    INSERT INTO daily_usage (user_id, usage_date, message_count)
    VALUES (?, ?, 1)
    ON CONFLICT(user_id, usage_date)
    DO UPDATE SET message_count = message_count + 1
    WHERE message_count < ?
    RETURNING message_count
  `).get(userId, date, FREE_DAILY_LIMIT)

  if (!row) {
    const current = db.prepare(`
      SELECT message_count FROM daily_usage
      WHERE user_id = ? AND usage_date = ?
    `).get(userId, date)

    return {
      allowed: false,
      used: current?.message_count || 0,
      dailyLimit: FREE_DAILY_LIMIT,
      remaining: 0,
      date
    }
  }

  return {
    allowed: true,
    used: row.message_count,
    dailyLimit: FREE_DAILY_LIMIT,
    remaining: Math.max(0, FREE_DAILY_LIMIT - row.message_count),
    date
  }
}

export function releaseDailyUsage(userId, date) {
  db.prepare(`
    UPDATE daily_usage
    SET message_count = MAX(0, message_count - 1)
    WHERE user_id = ? AND usage_date = ?
  `).run(userId, date)
}

export function registerAuthRoutes(app) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now())

  app.post('/api/auth/register', (req, res) => {
    if (rateLimited(req, res, 'register')) return

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    const email = typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : ''
    const password = req.body?.password

    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: 'Name must be 2–60 characters.' })
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return res.status(400).json({ error: 'Enter a valid email address.' })
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be 8–128 characters.' })
    }

    try {
      const id = randomBytes(16).toString('hex')
      const salt = randomBytes(16).toString('hex')
      const derived = scryptSync(password, salt, 64).toString('hex')
      const passwordHash = `${salt}:${derived}`

      db.prepare(`
        INSERT INTO users (id, name, email, password_hash, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, name, email, passwordHash, Date.now())

      const user = db.prepare(
        'SELECT id, name, email, created_at FROM users WHERE id = ?'
      ).get(id)

      createSession(id, res)
      return res.status(201).json({ user: publicUser(user) })
    } catch (error) {
      if (error.code === 'ERR_SQLITE_ERROR' || /UNIQUE constraint failed/i.test(error.message)) {
        return res.status(409).json({ error: 'An account with this email may already exist.' })
      }
      console.error('Registration error:', error.message)
      return res.status(500).json({ error: 'Could not create account.' })
    }
  })

  app.post('/api/auth/login', (req, res) => {
    if (rateLimited(req, res, 'login')) return

    const email = typeof req.body?.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : ''
    const password = req.body?.password

    if (!email || typeof password !== 'string' || password.length > 128) {
      return res.status(400).json({ error: 'Email and password are required.' })
    }

    const user = db.prepare(
      'SELECT * FROM users WHERE email = ?'
    ).get(email)

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' })
    }

    const [salt, storedHash] = user.password_hash.split(':')
    const actualHash = scryptSync(password, salt, 64)
    const expectedHash = Buffer.from(storedHash, 'hex')

    if (actualHash.length !== expectedHash.length ||
        !timingSafeEqual(actualHash, expectedHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' })
    }

    createSession(user.id, res)
    return res.json({ user: publicUser(user) })
  })

  app.post('/api/auth/logout', (req, res) => {
    const token = getCookie(req, 'atoz_session')
    if (token && /^[a-f0-9]{64}$/.test(token)) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
    }
    clearSessionCookie(res)
    res.json({ success: true })
  })

  app.get('/api/auth/me', (req, res) => {
    const user = getCurrentUser(req)
    res.json({ user: user ? publicUser(user) : null })
  })

  app.get('/api/usage', requireAuth, (req, res) => {
    const today = getUsageDate()
    const usage = db.prepare(`
      SELECT message_count FROM daily_usage
      WHERE user_id = ? AND usage_date = ?
    `).get(req.user.id, today)

    const used = usage?.message_count || 0
    res.json({
      plan: 'free',
      date: today,
      used,
      dailyLimit: FREE_DAILY_LIMIT,
      remaining: Math.max(0, FREE_DAILY_LIMIT - used)
    })
  })
}
