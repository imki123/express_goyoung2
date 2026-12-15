import express from 'express'
import jwt from 'jsonwebtoken'
import request from 'supertest'
import accountBookRouter from '../../src/router/accountBook'
import { ACCOUNT_BOOK_SESSION_AUDIENCE } from '../../src/router/accountBook/constants'
import { verifyAccountBookGoogleCredential } from '../../src/router/accountBook/googleAuth'
import { accountBookSessionCheck } from '../../src/middleware/accountBookMiddleware'

jest.mock('../../src/router/accountBook/googleAuth')
jest.mock('../../src/model/accountBookSheet', () => ({
  Sheet: { find: jest.fn(() => ({ sort: jest.fn().mockResolvedValue([]) })) },
}))
jest.mock('../../src/model/accountBookType', () => ({
  Type: { findOne: jest.fn().mockResolvedValue(null) },
}))

const verify = jest.mocked(verifyAccountBookGoogleCredential)
const app = express()
app.use(express.json())
app.use(/^\/accountBook/, async (req, res, next) => {
  await accountBookSessionCheck(req, res)
  next()
})
app.use('/accountBook', accountBookRouter)

const testSecret = 'account-book-test-secret'
const clientId = 'account-book-test-client'
const userEmail = 'allowed@example.test'
const credential = 'test-provider-credential'
const loginPath = '/accountBook/user/login'
const tokenCheckPath = '/accountBook/user/checkToken'
const env = process.env

beforeEach(() => {
  process.env = {
    ...env,
    GOOGLE_SECRET: testSecret,
    ACCOUNT_BOOK_GOOGLE_CLIENT_ID: clientId,
    ALLOWED_EMAIL_FOR_ACCOUNT_BOOK: 'other@example.test,' + userEmail,
  }
  verify.mockReset()
})

afterEach(() => {
  process.env = env
})

const identity = {
  email: userEmail,
  sub: 'test-subject',
  email_verified: true,
  name: 'Test User',
}

it('requires a Google credential before calling the verifier', async () => {
  const response = await request(app).post(loginPath).send({})
  expect(response.status).toBe(400)
  expect(response.body.token).toBeUndefined()
  expect(verify).not.toHaveBeenCalled()
})

it('fails closed when the account-book client ID is missing', async () => {
  delete process.env.ACCOUNT_BOOK_GOOGLE_CLIENT_ID
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(500)
  expect(response.body.token).toBeUndefined()
  expect(verify).not.toHaveBeenCalled()
})

it('rejects a credential rejected by Google verification', async () => {
  verify.mockRejectedValueOnce(new Error('invalid credential fixture'))
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(401)
  expect(response.body.token).toBeUndefined()
})

it('rejects credentials without a verified identity', async () => {
  verify.mockResolvedValueOnce(null)
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(401)
  expect(response.body.token).toBeUndefined()
})

it('rejects a verified identity that is not on the allowlist', async () => {
  verify.mockResolvedValueOnce({ ...identity, email: 'denied@example.test' })
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(200)
  expect(response.text).toBe('email error')
})

it('issues and honors a session for an allowed verified identity', async () => {
  verify.mockResolvedValueOnce(identity)
  const response = await request(app).post(loginPath).send({ credential })
  expect(verify).toHaveBeenCalledWith(credential, clientId)
  expect(response.status).toBe(200)
  const { token } = response.body
  expect(response.body.email).toBe(identity.email)
  expect(jwt.verify(token, testSecret)).toMatchObject({
    aud: ACCOUNT_BOOK_SESSION_AUDIENCE,
    email: identity.email,
  })
  const session = await request(app)
    .post(tokenCheckPath)
    .set('Authorization', 'Bearer ' + token)
  expect(session.body).toMatchObject({ email: identity.email, token })
  const sheets = await request(app)
    .get('/accountBook/sheet')
    .set('Authorization', 'Bearer ' + token)
  expect(sheets.status).toBe(200)
  expect(sheets.body).toEqual([])
})

it('requires a valid session for sheet and category access', async () => {
  const sheetResponse = await request(app).get('/accountBook/sheet')
  const typeResponse = await request(app).get('/accountBook/type')
  expect(sheetResponse.status).toBe(401)
  expect(typeResponse.status).toBe(401)
})

it('requires a fresh sign-in after the session audience changes', async () => {
  const previousToken = jwt.sign({ email: userEmail }, testSecret, {
    issuer: 'express_goyoung2',
    audience: 'account_book_app',
  })
  const session = await request(app)
    .post(tokenCheckPath)
    .set('Authorization', 'Bearer ' + previousToken)
  expect(session.body).toBe(false)
})

it('retains the allowed email logs for verified Google identities', async () => {
  const info = jest.spyOn(console, 'info').mockImplementation(() => undefined)
  try {
    verify.mockResolvedValueOnce(identity)
    await request(app).post(loginPath).send({ credential }).expect(200)
    expect(info).toHaveBeenCalledWith('## allowedEmails:', [
      'other@example.test',
      userEmail,
    ])
    expect(info).toHaveBeenCalledWith('## isAuthorizedEmail:', userEmail)
  } finally {
    info.mockRestore()
  }
})

it('retains the unauthenticated user endpoint response', async () => {
  const response = await request(app).get('/accountBook/user/')
  expect(response.status).toBe(403)
  expect(response.body).toEqual({ error: '인증이 필요합니다.' })
})
