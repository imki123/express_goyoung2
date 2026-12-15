import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { cookieOptions } from '../../cookie'
import {
  ACCOUNT_BOOK_ACCESS_TOKEN,
  ACCOUNT_BOOK_SESSION_AUDIENCE,
} from './constants'
import type { AccountBookJwtPayload } from '../../model/accountBookUser'
import { getAccountBookSession } from '../../middleware/accountBookMiddleware'
import { verifyGoogleCredential } from '../memo/googleAuth'
import { logProcessError } from '../../processErrorLogger'

const userRouter = Router()

const urls = {
  root: '/',
  login: '/login',
  checkToken: '/checkToken',
  logout: '/logout',
}

const isAuthorizedEmail = (email: string) =>
  (process.env.ALLOWED_EMAIL_FOR_ACCOUNT_BOOK ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .includes(email)

userRouter.post(urls.login, async (req, res) => {
  const credential: unknown = req.body?.credential
  if (typeof credential !== 'string' || !credential.trim()) {
    return res.status(400).json({ error: 'Google credential required' })
  }

  const secret = process.env.GOOGLE_SECRET
  const googleClientId = process.env.ACCOUNT_BOOK_GOOGLE_CLIENT_ID?.trim()
  if (!secret || !googleClientId) {
    return res
      .status(500)
      .json({ error: 'Server authentication configuration is missing' })
  }

  let identity: Awaited<ReturnType<typeof verifyGoogleCredential>>
  try {
    identity = await verifyGoogleCredential(credential, googleClientId)
  } catch {
    return res.status(401).json({ error: 'Invalid Google credential' })
  }
  if (!identity) {
    return res.status(401).json({ error: 'Invalid Google credential' })
  }

  if (!isAuthorizedEmail(identity.email)) {
    return res.status(403).json({ error: 'Email not authorized' })
  }

  try {
    const user: AccountBookJwtPayload = {
      email: identity.email,
      name: identity.name,
      picture: identity.picture,
    }
    const token = jwt.sign(user, secret, {
      algorithm: 'HS256',
      issuer: 'express_goyoung2',
      audience: ACCOUNT_BOOK_SESSION_AUDIENCE,
      expiresIn: '60d',
    })
    return res.json({ token, ...user })
  } catch (error) {
    logProcessError('[accountBookLogin] Error:', error)
    return res.status(500).json({ error: 'Unable to issue session' })
  }
})

userRouter.post(urls.checkToken, (_req, res) => {
  const session = getAccountBookSession(res)
  return res.send(session ? { ...session.user, token: session.token } : false)
})

const tokenBlacklist: string[] = []

userRouter.post(urls.logout, async (req, res) => {
  try {
    const token = getAccountBookSession(res)?.token
    if (token && !tokenBlacklist.includes(token)) {
      tokenBlacklist.push(token)
      res.clearCookie(ACCOUNT_BOOK_ACCESS_TOKEN, cookieOptions())
      res.send(true)
    } else {
      res.send(false)
    }
  } catch (e) {
    console.info('Logout Fail!')
    res.status(500).send(e)
  }
})

userRouter.get(urls.root, (_req, res) => {
  const session = getAccountBookSession(res)
  if (!session)
    return res.status(401).json({ error: 'Authentication required' })
  return res.json(session.user)
})

export default userRouter
