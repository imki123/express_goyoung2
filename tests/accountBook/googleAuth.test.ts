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

it('verifies the credential for the configured account-book audience', async () => {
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

it('rejects an identity without a verified email', async () => {
  mockVerifyIdToken.mockResolvedValue({
    getPayload: () => ({ ...payload, email_verified: false }),
  })

  await expect(
    verifyAccountBookGoogleCredential('test-id-token', 'account-book-client')
  ).resolves.toBeNull()
})
