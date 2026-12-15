import type { Request, RequestHandler, Response } from 'express'
import jwt from 'jsonwebtoken'
import type { AccountBookJwtPayload } from '../model/accountBookUser'

import { ACCOUNT_BOOK_SESSION_AUDIENCE } from '../router/accountBook/constants'

type AccountBookSession = { user: AccountBookJwtPayload; token: string }

export const getAccountBookSession = (res: Response) =>
  res.locals.accountBookSession as AccountBookSession | undefined

export const accountBookSessionCheck = async (req: Request, res: Response) => {
  const secret = process.env.GOOGLE_SECRET

  if (!secret) {
    console.error('GOOGLE_SECRET 환경변수가 설정되지 않았습니다.')
    return
  }

  const authHeader = req.headers.authorization
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const bearerToken = authHeader.substring(7)
      const decoded = jwt.verify(bearerToken, secret, {
        issuer: 'express_goyoung2',
        algorithms: ['HS256'],
        audience: ACCOUNT_BOOK_SESSION_AUDIENCE,
      })

      if (typeof decoded !== 'string' && typeof decoded.email === 'string' && decoded.email) {
        const decodedUser: AccountBookJwtPayload = {
          email: decoded.email,
          name: decoded.name,
          picture: decoded.picture,
        }
        res.locals.accountBookSession = { user: decodedUser, token: bearerToken }
        console.info(
          `[tokenCheck] ${decoded.name}, ${decoded.email}, ${req.ip}, ${req.url}`
        )
      } else {
        console.info(`[invalidJwt] ${req.ip}, ${req.url}`)
      }
    } catch (err) {
      console.error(`tokenCheck error: ${req.ip}, ${req.url}, ${err}`)
    }
  } else {
    console.info(`[noToken] ${req.ip}, ${req.url}`)
  }
}

export const requireAccountBookSession: RequestHandler = (_req, res, next) => {
  if (!getAccountBookSession(res)) {
    res.status(401).json({ error: 'Authentication required' })
    return
  }
  next()
}
