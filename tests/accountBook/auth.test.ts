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
  name: 'Test User',
  picture: undefined,
} satisfies NonNullable<Awaited<ReturnType<typeof verifyAccountBookGoogleCredential>>>

it('Google ID 토큰이 없으면 검증을 호출하지 않고 400을 반환한다', async () => {
  const response = await request(app).post(loginPath).send({})
  expect(response.status).toBe(400)
  expect(response.body.token).toBeUndefined()
  expect(verify).not.toHaveBeenCalled()
})

it('가계부 Google 클라이언트 ID가 없으면 세션을 발급하지 않는다', async () => {
  delete process.env.ACCOUNT_BOOK_GOOGLE_CLIENT_ID
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(500)
  expect(response.body.token).toBeUndefined()
  expect(verify).not.toHaveBeenCalled()
})

it('Google 검증에서 오류가 나면 401을 반환하고 세션을 발급하지 않는다', async () => {
  verify.mockRejectedValueOnce(new Error('invalid credential fixture'))
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(401)
  expect(response.body.token).toBeUndefined()
})

it('Google 검증 결과에 확인된 사용자 정보가 없으면 세션을 발급하지 않는다', async () => {
  verify.mockResolvedValueOnce(null)
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(401)
  expect(response.body.token).toBeUndefined()
})

it('검증된 이메일도 허용 목록에 없으면 기존 이메일 오류 응답을 반환한다', async () => {
  verify.mockResolvedValueOnce({ ...identity, email: 'denied@example.test' })
  const response = await request(app).post(loginPath).send({ credential })
  expect(response.status).toBe(200)
  expect(response.text).toBe('email error')
})

it('허용된 이메일에 세션을 발급하고 세션 확인과 시트·카테고리 조회를 허용한다', async () => {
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

  await request(app)
    .get('/accountBook/type')
    .set('Authorization', 'Bearer ' + token)
    .expect(204)
})

it('세션이 없으면 시트·카테고리의 조회와 수정을 거절한다', async () => {
  await request(app).get('/accountBook/sheet').expect(401)
  await request(app).get('/accountBook/type').expect(401)
  await request(app)
    .patch('/accountBook/sheet/1')
    .send({ name: '테스트' })
    .expect(401)
  await request(app).patch('/accountBook/type').send({ types: [] }).expect(401)
})

it('이전 대상 값으로 발급한 가계부 세션은 세션 확인을 통과하지 못한다', async () => {
  const previousToken = jwt.sign({ email: userEmail }, testSecret, {
    issuer: 'express_goyoung2',
    audience: 'account_book_app',
  })
  const session = await request(app)
    .post(tokenCheckPath)
    .set('Authorization', 'Bearer ' + previousToken)
  expect(session.body).toBe(false)
})

it('만료된 가계부 세션으로는 시트를 조회할 수 없다', async () => {
  const expiredToken = jwt.sign({ email: userEmail }, testSecret, {
    issuer: 'express_goyoung2',
    audience: ACCOUNT_BOOK_SESSION_AUDIENCE,
    expiresIn: -1,
  })

  await request(app)
    .get('/accountBook/sheet')
    .set('Authorization', 'Bearer ' + expiredToken)
    .expect(401)
})

it('검증된 이메일의 허용 여부를 확인할 때 기존 콘솔 로그를 남긴다', async () => {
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

it('세션 없이 사용자 정보를 요청하면 기존 403 응답을 반환한다', async () => {
  const response = await request(app).get('/accountBook/user/')
  expect(response.status).toBe(403)
  expect(response.body).toEqual({ error: '인증이 필요합니다.' })
})
