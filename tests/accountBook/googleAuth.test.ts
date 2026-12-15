import { verifyAccountBookGoogleCredential } from '../../src/router/accountBook/googleAuth'

const mockVerifyIdToken = jest.fn()
jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn(() => ({
    verifyIdToken: (...args: unknown[]) => mockVerifyIdToken(...args),
  })),
}))

const payload = {
  sub: 'account-book-subject',
  email: 'allowed@example.test',
  email_verified: true,
  name: 'Test User',
}

beforeEach(() => {
  mockVerifyIdToken.mockReset()
})

it('Google SDK에 원본 ID 토큰과 가계부 클라이언트 ID를 전달한다', async () => {
  mockVerifyIdToken.mockResolvedValue({ getPayload: () => payload })

  await expect(
    verifyAccountBookGoogleCredential('test-id-token', 'account-book-client')
  ).resolves.toEqual({
    email: payload.email,
    name: payload.name,
    picture: undefined,
  })
  expect(mockVerifyIdToken).toHaveBeenCalledWith({
    idToken: 'test-id-token',
    audience: 'account-book-client',
  })
})

it.each([
  ['페이로드가 없음', undefined],
  ['사용자 식별자가 비어 있음', { ...payload, sub: '' }],
  ['이메일이 비어 있음', { ...payload, email: '' }],
  ['이메일이 검증되지 않음', { ...payload, email_verified: false }],
])('사용자 정보로 인정하지 않는다: %s', async (_condition, googlePayload) => {
  mockVerifyIdToken.mockResolvedValue({
    getPayload: () => googlePayload,
  })

  await expect(
    verifyAccountBookGoogleCredential('test-id-token', 'account-book-client')
  ).resolves.toBeNull()
})
