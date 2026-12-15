import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { cookieOptions } from '../../cookie'
import { ACCOUNT_BOOK_ACCESS_TOKEN, ACCOUNT_BOOK_SESSION_AUDIENCE } from './constants'
import type { AccountBookJwtPayload } from '../../model/accountBookUser'
import { getAccountBookSession } from '../../middleware/accountBookMiddleware'
import { verifyAccountBookGoogleCredential } from './googleAuth'
import { logProcessError } from '../../processErrorLogger'

const userRouter = Router()

const urls = {
  root: '/',
  login: '/login',
  checkToken: '/checkToken',
  logout: '/logout',
}

const isAuthorizedEmail = (email: string) => {
  const allowedEmails = process.env.ALLOWED_EMAIL_FOR_ACCOUNT_BOOK?.split(',')
  console.info('## allowedEmails:', allowedEmails)
  console.info('## isAuthorizedEmail:', email)

  return allowedEmails?.includes(email)
}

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

  let identity: Awaited<ReturnType<typeof verifyAccountBookGoogleCredential>>
  try {
    identity = await verifyAccountBookGoogleCredential(credential, googleClientId)
  } catch {
    return res.status(401).json({ error: 'Invalid Google credential' })
  }
  if (!identity) {
    return res.status(401).json({ error: 'Invalid Google credential' })
  }

  try {
    if (!isAuthorizedEmail(identity.email)) {
      return res.send('email error')
    }
    const userPayload: AccountBookJwtPayload = identity
    const token = jwt.sign(userPayload, secret, {
      algorithm: 'HS256',
      issuer: 'express_goyoung2',
      audience: ACCOUNT_BOOK_SESSION_AUDIENCE,
      expiresIn: '60d',
    })
    return res.send({ token, ...userPayload })
  } catch (error) {
    logProcessError('[accountBookLogin] Error:', error)
    return res.status(500).json({ error: 'Unable to issue session' })
  }
})

userRouter.post(urls.checkToken, async (_req, res) => {
  try {
    const session = getAccountBookSession(res)
    if (session) {
      res.send({ ...session.user, token: session.token })
    } else {
      console.error('/checkToken: No decodedUser!!')
      res.send(false)
    }
  } catch (e) {
    logProcessError('/checkToken error:', e)
    res.status(500).send(e)
  }
})

const tokenBlacklist: string[] = []

userRouter.post(urls.logout, async (_req, res) => {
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

userRouter.get(urls.root, async (_req, res) => {
  try {
    const decodedUser = getAccountBookSession(res)?.user
    if (decodedUser) {
      res.send(decodedUser)
    } else {
      res.status(403).send({ error: '인증이 필요합니다.' })
    }
  } catch (e) {
    res.status(500).send(e)
  }
})

export default userRouter
