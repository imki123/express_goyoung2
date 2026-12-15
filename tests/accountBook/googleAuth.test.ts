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
  picture: 'https://example.test/profile.png',
}

beforeEach(() => {
  mockVerifyIdToken.mockReset()
})

it('가계부 대상으로 Google ID 토큰을 검증해 사용자 정보를 반환한다', async () => {
  mockVerifyIdToken.mockResolvedValue({ getPayload: () => payload })

  await expect(
    verifyAccountBookGoogleCredential('test-id-token', 'account-book-client')
  ).resolves.toMatchObject({
    email: payload.email,
    name: payload.name,
    picture: payload.picture,
  })
  expect(mockVerifyIdToken).toHaveBeenCalledWith(
    expect.objectContaining({
      idToken: 'test-id-token',
      audience: 'account-book-client',
    })
  )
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
