import type { RequestHandler, Response } from 'express'
import jwt from 'jsonwebtoken'
import type { AccountBookJwtPayload } from '../model/accountBookUser'
import { ACCOUNT_BOOK_SESSION_AUDIENCE } from '../router/accountBook/constants'

type AccountBookSession = { user: AccountBookJwtPayload; token: string }

export const getAccountBookSession = (res: Response) =>
  res.locals.accountBookSession as AccountBookSession | undefined

export const readAccountBookSession: RequestHandler = (req, res, next) => {
  const secret = process.env.GOOGLE_SECRET
  const authorization = req.headers.authorization

  if (secret && authorization?.startsWith('Bearer ')) {
    const token = authorization.slice(7)
    try {
      const decoded = jwt.verify(token, secret, {
        algorithms: ['HS256'],
        issuer: 'express_goyoung2',
        audience: ACCOUNT_BOOK_SESSION_AUDIENCE,
      })

      if (typeof decoded !== 'string' && typeof decoded.email === 'string') {
        res.locals.accountBookSession = {
          token,
          user: {
            email: decoded.email,
            name: decoded.name,
            picture: decoded.picture,
          },
        }
      }
    } catch {
      // A missing, expired, or invalid session must not authorize the request.
    }
  }

  next()
}

export const requireAccountBookSession: RequestHandler = (_req, res, next) => {
  if (!getAccountBookSession(res)) {
    res.status(401).json({ error: 'Authentication required' })
    return
  }

  next()
}
